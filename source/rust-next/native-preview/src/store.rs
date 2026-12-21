//! Fixed-output, no-request protocol. An unfinished or cancelled capture has
//! no completion marker. Readers must check the manifest hash
//! and every file hash, even if the OS left a directory after a crash.
use crate::{
    cancel::Stop,
    color::Color,
    error::{Fault, Result, ensure},
    model::{Job, Pass, Snapshot},
    pixels::{MatteCheck, Rows, Stats, reorder},
};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    env,
    fs::{self, File, OpenOptions},
    io::{Read, Seek, Write},
    path::PathBuf,
};
use tempfile::{Builder, TempDir};

struct Directory {
    #[cfg(windows)]
    _guard: File,
    #[cfg(unix)]
    inode: (u64, u64),
    dir: TempDir,
}

impl Directory {
    fn new() -> Result<Self> {
        let temp = env::temp_dir();
        ensure!(temp.is_absolute(), "temporary directory is not absolute")?;
        #[cfg(windows)]
        {
            use std::path::{Component, Prefix};
            ensure!(
                matches!(temp.components().next(), Some(Component::Prefix(p)) if
                matches!(p.kind(), Prefix::Disk(_)|Prefix::VerbatimDisk(_))),
                "local temporary drive required",
            )?;
        }
        let mut builder = Builder::new();
        builder.prefix("DoveFrame-v1-").rand_bytes(20);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            builder.permissions(fs::Permissions::from_mode(0o700));
        }
        let dir = builder.tempdir_in(temp)?;
        #[cfg(windows)]
        let _guard = {
            use std::os::windows::fs::OpenOptionsExt;
            // FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT
            // Allow read/write, never FILE_SHARE_DELETE during capture.
            OpenOptions::new()
                .read(true)
                .custom_flags(0x0220_0000)
                .share_mode(3)
                .open(dir.path())?
        };
        #[cfg(unix)]
        let inode = {
            use std::os::unix::fs::MetadataExt;
            let m = fs::symlink_metadata(dir.path())?;
            (m.dev(), m.ino())
        };
        let private = Self {
            dir,
            #[cfg(windows)]
            _guard,
            #[cfg(unix)]
            inode,
        };
        private.check()?;
        Ok(private)
    }
    fn check(&self) -> Result<()> {
        let m = fs::symlink_metadata(self.dir.path())?;
        ensure!(
            m.is_dir() && !m.is_symlink(),
            "capture directory is not private",
        )?;
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt;
            ensure!(m.file_attributes() & 0x400 == 0, "unexpected reparse point")?;
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::MetadataExt;
            ensure!(
                (m.dev(), m.ino()) == self.inode && m.mode() & 0o077 == 0,
                "capture directory changed",
            )?;
        }
        Ok(())
    }

    fn create(&self, name: &'static str) -> Result<File> {
        ensure!(
            matches!(
                name,
                "original.rgba"
                    | "proxy.rgba"
                    | "proxy-black.rgba"
                    | "report.json"
                    | "READY"
                    | "REVIEW"
            ),
            "unexpected output file",
        )?;
        self.check()?;
        let mut open = OpenOptions::new();
        open.read(true).write(true).create_new(true);
        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            open.share_mode(0);
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            open.mode(0o600);
        }
        Ok(open.open(self.dir.path().join(name))?)
    }
    fn write(&self, name: &'static str, bytes: &[u8]) -> Result<()> {
        let mut file = self.create(name)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        ensure!(
            file.metadata()?.len() == bytes.len() as u64,
            "truncated report",
        )?;
        Ok(())
    }
}

#[derive(Serialize)]
struct Frame {
    job: Job,
    name: &'static str,
    actual_region: [i32; 4],
    checkout_us: u128,
    stream_us: u128,
    host_row_bytes: usize,
    output_row_bytes: usize,
    white: f64,
    sha256: String,
    stats: Stats,
    #[serde(skip)]
    file: File,
}

pub(crate) struct Store {
    pub(crate) stop: Stop,
    frames: Vec<Frame>,
    matte: MatteCheck,
    directory: Directory,
}

#[derive(Serialize)]
struct Manifest<'a> {
    schema: &'static str,
    surface: &'static str,
    alpha_test: &'static str,
    source: &'a Snapshot,
    color: &'a Color,
    timestamp_and_state_stable: bool,
    frame_and_suite_cleanup_ok: bool,
    verify_us: u128,
    elapsed_ms: u128,
    frames: &'a [Frame],
    matte: &'a MatteCheck,
}

impl Store {
    pub(crate) fn new() -> Result<Self> {
        let directory = Directory::new()?;
        Ok(Self {
            stop: Stop::new(directory.dir.path()),
            directory,
            frames: vec![],
            matte: MatteCheck::default(),
        })
    }
    #[cfg(test)]
    pub(crate) fn path(&self) -> &std::path::Path {
        self.directory.dir.path()
    }
    pub(crate) fn stream(
        &mut self,
        job: Job,
        region: [i32; 4],
        rows: Rows<'_>,
        checkout_us: u128,
    ) -> Result<()> {
        let started = std::time::Instant::now();
        let shape = job.shape;
        self.stop.check()?;
        ensure!(shape == rows.shape, "unexpected world geometry")?;
        let mut file = self.directory.create(job.pass.file())?;
        let mut previous = if job.pass == Pass::ProxyBlack {
            let reference = self
                .frames
                .last_mut()
                .filter(|f| {
                    f.job.pass == Pass::Proxy && f.job.shape == shape && f.job.factor == job.factor
                })
                .ok_or(Fault::new("missing straight reference"))?;
            reference.file.rewind()?;
            Some((&mut reference.file, vec![0; shape.row()]))
        } else {
            None
        };
        let mut out = vec![0; shape.row()];
        let mut stats = Stats::default();
        let mut hash = Sha256::new();
        for y in 0..shape.height {
            if y % 16 == 0 {
                self.stop.check()?;
            }
            let pair = if let Some((prior, buffer)) = &mut previous {
                prior.read_exact(buffer)?;
                Some((buffer.as_slice(), &mut self.matte))
            } else {
                None
            };
            reorder(rows.get(y)?, &mut out, shape.depth, &mut stats, pair)?;
            file.write_all(&out)?;
            hash.update(&out);
        }
        let sha256 = format!("{:x}", hash.finalize());
        self.frames.push(Frame {
            job,
            name: job.pass.file(),
            actual_region: region,
            checkout_us,
            stream_us: started.elapsed().as_micros(),
            host_row_bytes: rows.step,
            output_row_bytes: shape.row(),
            white: shape.depth.white(),
            sha256,
            stats,
            file,
        });
        self.stop.check()
    }

    /// This runs outside Access::run after all receipts and host resources
    /// have been released. No extra full-resolution copy is kept in memory.
    pub(crate) fn finish(
        mut self,
        source: &Snapshot,
        color: &Color,
    ) -> Result<(PathBuf, &'static str)> {
        let verify_start = std::time::Instant::now();
        let expected = Job::plan(source.shape)?;
        ensure!(
            self.frames.iter().map(|f| f.job).eq(expected),
            "incomplete frame sequence",
        )?;
        let mut block = vec![0u8; 128 * 1024];
        for frame in &mut self.frames {
            self.stop.check()?;
            frame.file.sync_all()?;
            let mut remaining = frame.job.shape.bytes();
            ensure!(
                frame.file.metadata()?.len() == remaining as u64,
                "incomplete surface",
            )?;
            frame.file.rewind()?;
            let mut verified = Sha256::new();
            while remaining > 0 {
                self.stop.check()?;
                let count = remaining.min(block.len());
                frame.file.read_exact(&mut block[..count])?;
                verified.update(&block[..count]);
                remaining -= count;
            }
            ensure!(
                format!("{:x}", verified.finalize()) == frame.sha256,
                "surface digest mismatch",
            )?;
        }
        let alpha_test = if self.frames.iter().any(|f| f.stats.alpha_outside != 0) {
            "alpha-out-of-range"
        } else if self.matte.samples == 0 {
            "no-exact-proxy"
        } else if !self.matte.passes() {
            "matte-mismatch"
        } else if self.frames[0].stats.alpha_partial == 0 {
            "no-partial-alpha"
        } else {
            "partial-alpha-checked"
        };
        let marker = if alpha_test == "partial-alpha-checked" {
            "READY"
        } else {
            "REVIEW"
        };
        let data = serde_json::to_vec_pretty(&Manifest {
            schema: "dove-frame/v1",
            surface: "working-rgba-le-top-down-no-display-transform",
            alpha_test,
            source,
            color,
            timestamp_and_state_stable: true,
            frame_and_suite_cleanup_ok: true,
            verify_us: verify_start.elapsed().as_micros(),
            elapsed_ms: self.stop.millis(),
            frames: &self.frames,
            matte: &self.matte,
        })
        .map_err(|_| Fault::new("report encoding"))?;
        drop(self.frames);
        self.directory.write("report.json", &data)?;
        self.stop.check()?;
        self.directory
            .write(marker, format!("{:x}\n", Sha256::digest(&data)).as_bytes())?;
        Ok((self.directory.dir.keep(), marker))
    }
}
