//! Stateful, bounded edit engine. The AE journal keeps the authoritative
//! write result. A missing host answer cannot be converted to a retry here.
mod clock;
#[cfg(any(test, target_arch = "wasm32"))]
mod draft;
mod motion;
pub mod native;
mod pressure;
mod proof;
mod recipe;
#[cfg(target_arch = "wasm32")]
mod wasm;

use serde_json::{Value, json};
use std::collections::{BTreeMap, VecDeque};

pub const ABI: u32 = 10001;
pub const LIMIT: usize = 256 * 1024;
const ACTIVE: usize = 128;
const HISTORY: usize = 256;

#[derive(Default)]
pub struct Engine {
    seq: u64,
    pending: BTreeMap<String, Ticket>,
    retired: VecDeque<String>,
}
struct Ticket {
    serial: u64,
    identity: String,
    canceled: bool,
    mutation: bool,
}
fn identity(q: &Value) -> Result<String, String> {
    if !q.is_object() {
        return Err("missing operation identity".into());
    }
    let result = q.to_string();
    if result.len() > 4096 {
        return Err("operation identity too large".into());
    }
    Ok(result)
}
fn request_id(q: &Value) -> Result<&str, String> {
    q["id"]
        .as_str()
        .filter(|s| {
            !s.is_empty()
                && s.len() <= 100
                && s.bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"_.:-".contains(&b))
        })
        .ok_or_else(|| "invalid request id".into())
}

impl Engine {
    pub fn run(&mut self, q: &Value) -> Result<Value, String> {
        match q["op"].as_str() {
            Some("hello") => Ok(
                json!({"abi":ABI,"capacity":ACTIVE,"pending":self.pending.len(),"retired":self.retired.len(),"seq":self.seq}),
            ),
            Some("clock") => clock::sample(q),
            Some("shot") => native::shot(q),
            Some("grid") => clock::grid(q),
            Some("proof") => proof::plan(q),
            Some("pressure") => pressure::decide(q),
            Some("window") => clock::window(q),
            Some("gain") => recipe::gain(q),
            Some("curve") => recipe::curve(q),
            Some("keyframes") => dove_heritage::keyframes(q),
            Some("recipe") => recipe::recipe(q),
            Some("issue") => self.issue(q),
            Some("cancel") => {
                let id = request_id(q)?;
                let t = self.pending.get_mut(id).ok_or("unknown request")?;
                t.canceled = true;
                Ok(json!({"queryHost":t.mutation,"serial":t.serial}))
            }
            Some("settle") => self.settle(q),
            Some("outcome") => {
                let id = request_id(q)?;
                Ok(match self.pending.get(id) {
                    Some(t) => {
                        json!({"state":"pending","serial":t.serial,"canceled":t.canceled,"queryHost":t.mutation})
                    }
                    None => {
                        json!({"state":if self.retired.iter().any(|s|s==id){"settled"}else{"unknown"},"queryHost":true})
                    }
                })
            }
            _ => Err("unsupported operation".into()),
        }
    }

    fn issue(&mut self, q: &Value) -> Result<Value, String> {
        let id = request_id(q)?;
        if self.pending.len() >= ACTIVE {
            return Err("pending request limit".into());
        }
        if self.pending.contains_key(id) || self.retired.iter().any(|s| s == id) {
            return Err("duplicate request".into());
        }
        let mut spec = recipe::recipe(q)?;
        motion::attach(q, &mut spec)?;
        let key = identity(&q["identity"])?;
        let mutation = q["mutation"] == true;
        self.seq = self.seq.checked_add(1).ok_or("session exhausted")?;
        let serial = self.seq;
        self.pending.insert(
            id.to_owned(),
            Ticket {
                serial,
                identity: key,
                canceled: false,
                mutation,
            },
        );
        spec["serial"] = json!(serial);
        spec["abi"] = json!(ABI);
        Ok(spec)
    }

    fn settle(&mut self, q: &Value) -> Result<Value, String> {
        let id = request_id(q)?;
        let t = self.pending.get(id).ok_or("unknown or late result")?;
        if q["serial"].as_u64() != Some(t.serial) || identity(&q["identity"])? != t.identity {
            return Err("receipt identity mismatch".into());
        }
        if t.mutation && q["unknown"] == true {
            return Ok(json!({"publish":false,"queryHost":true}));
        }
        let publish = !t.canceled && q["stale"] != true;
        self.pending.remove(id);
        if self.retired.len() >= HISTORY {
            self.retired.pop_front();
        }
        self.retired.push_back(id.to_owned());
        Ok(json!({"publish":publish,"queryHost":false}))
    }

    pub fn process(&mut self, bytes: &[u8]) -> String {
        let ans = if bytes.len() > LIMIT {
            Err("message too large".into())
        } else {
            serde_json::from_slice(bytes)
                .map_err(|e| e.to_string())
                .and_then(|q| self.run(&q))
        };
        match ans {
            Ok(data) => json!({"ok":true,"data":data}),
            Err(e) => json!({"ok":false,"error":e}),
        }
        .to_string()
    }
}
