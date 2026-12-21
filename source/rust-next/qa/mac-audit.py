#!/usr/bin/env python3
"""Read-only cross-platform Dove macOS ZIP audit. No extraction, installation or execution."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import struct
import sys
import unicodedata
import xml.etree.ElementTree as ET
import zipfile

MODEL = 'bin/mac/depth/DepthAnythingV2SmallF16.mlpackage/'
HELPER = 'bin/mac/PeiBaoFlowRoto'
ARM, INTEL = ['bin/mac/node/' + a + '/node' for a in ('arm64', 'x64')]
R26_RUNTIME = {
    HELPER: 'e9a9dad7324e9625598b86af52717ecbd82f8a6d83ab4e8761f03125ed0ff327',
    MODEL + 'Data/com.apple.CoreML/model.mlmodel': '44ac97a3efcfd52113183fb2862ff59cd0368e9ec2e30a90a54980dd11407042',
    MODEL + 'Data/com.apple.CoreML/weights/weight.bin': 'fa60d9b6a155734f59029ebb882fd54e549bfaee3539c1a9cbd2cbbab64a0fed',
    MODEL + 'Manifest.json': '2883ae290c48fe916dc5ececac03a7d847fa277165a49ef5652fa1d2b9cb55f7',
    'bin/mac/node/LICENSE': '1474fea5eff88dc92763acca3ca1f54b51fa153be1529eae74ace35957aea9ce',
    ARM: 'e2d4915d03eda6a2f00a09920e7eeb7a04ad123f9aaad61b1481179fe1bf50e0',
    INTEL: '96df1150d8a9e72a34e7337f5032169aa7ff500c934d67bd2abcc40683fe006c'
}
R26_ZIP = '32137d8f76bd8429f2ee0855818239a10f8ec40852edcf3a17bb889425928a45'
COFFEE = 'cc02f8ca188b167c775a7101b5d767d1e71792cf762c33d6fa15a4599b5a8de7'
CPUS = {0x01000007:'x86_64', 0x0100000c:'arm64'}
SIG = {1:'sha1', 2:'sha256', 3:'sha256', 4:'sha384', 5:'sha512'}


def require(test, message):
    if not test:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def file_hash(file):
    h = hashlib.sha256()
    with file.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 512), b''):
            h.update(block)
    return h.hexdigest()


def unique_object(pairs):
    out = {}
    for key, value in pairs:
        require(key not in out, 'Repeated JSON key: ' + key)
        out[key] = value
    return out


def text_field(data, start, limit):
    require(0 <= start < limit <= len(data), 'Invalid Mach-O string offset')
    buf = bytes(data[start:min(limit, start+2048)])
    end = buf.find(b'\0')
    require(end >= 0, 'Unterminated Mach-O field')
    return buf[:end].decode('utf-8')


def ver(v):
    return f'{v >> 16}.{(v >> 8) & 255}.{v & 255}'


def directory(blob, image, boundary):
    # Validate page hashes only. Trust, requirements, CMS and notarization
    # are not adjudicated from file bytes; inspect them on macOS.
    magic, length, version, flags, at, ident, special, count, limit = struct.unpack_from('>9I', blob)
    require(magic == 0xfade0c02 and length == len(blob), 'Invalid CodeDirectory')
    size, kind, _, shift = struct.unpack_from('>4B', blob, 36)
    require(kind in SIG and size == (20 if kind == 3 else hashlib.new(SIG[kind]).digest_size), 'Unknown code hash')
    if version >= 0x20100:
        require(struct.unpack_from('>I', blob, 44)[0] == 0, 'Scattered code hashes require native checks')
    team = struct.unpack_from('>I', blob, 48)[0] if version >= 0x20200 else 0
    if version >= 0x20300 and limit == 0:
        limit = struct.unpack_from('>Q', blob, 56)[0]
    require(0 < limit == boundary <= len(image), 'CodeDirectory range mismatch')
    require(shift == 0 or 9 <= shift <= 22, 'Invalid code page size')
    page = (1 << shift) if shift else limit
    require((limit+page-1)//page == count and at+count*size <= length and at-special*size >= 44,
            'CodeDirectory slot table mismatch')
    for i in range(count):
        actual = hashlib.new(SIG[kind], image[i*page:min((i+1)*page, limit)]).digest()[:size]
        require(actual == blob[at+i*size:at+(i+1)*size], f'Executable page {i} differs from CodeDirectory')
    return dict(identifier=text_field(blob, ident, at), team=text_field(blob, team, at) if team else None,
                flags=hex(flags), adhoc=bool(flags & 2), hardenedRuntime=bool(flags & 0x10000),
                codeLimit=limit, algorithm=SIG[kind], pageBytes=page, verifiedCodePages=count)


def signature(image, offset, size):
    require(0 < offset < len(image) and offset + size <= len(image), 'Signature bounds')
    raw = image[offset:offset+size]
    magic, length, entries = struct.unpack_from('>3I', raw)
    require(magic == 0xfade0cc0 and 12+8*entries <= length <= len(raw) and entries <= 32,
            'Invalid signature container')
    slots = {}
    for n in range(entries):
        kind, pos = struct.unpack_from('>II', raw, 12+8*n)
        tag, chunk = struct.unpack_from('>II', raw, pos)
        require(kind not in slots and pos >= 12+8*entries and chunk >= 8 and pos+chunk <= length,
                'Invalid signature entry')
        slots[kind] = (tag, raw[pos:pos+chunk])
    require(0 in slots, 'Missing primary CodeDirectory')
    dirs = [directory(slots[i][1], image, offset) for i in sorted(slots) if i == 0 or 0x1000 <= i < 0x1005]
    cms = slots.get(0x10000)
    if cms:
        require(cms[0] == 0xfade0b01, 'Malformed CMS wrapper')
    cms_size = len(cms[1])-8 if cms else 0
    return {'kind':'ad-hoc' if dirs[0]['adhoc'] else 'embedded-CMS' if cms_size else 'no-CMS',
            'cmsBytes':cms_size, 'codeDirectories':dirs, 'systemTrust':'not-tested'}


def inspect_slice(image, expected_cpu=None):
    magic, cpu, subtype, filetype, count, size, flags, _ = struct.unpack_from('<8I', image)
    require(magic == 0xfeedfacf and cpu in CPUS and filetype == 2, 'Expected a 64-bit Mach-O executable')
    require(expected_cpu is None or expected_cpu == cpu, 'CPU table mismatch')
    require(0 < count <= 4096 and 32+size <= len(image), 'Invalid load command table')
    deployment, sdk, uuid = None, None, None
    libs, paths = [], []
    sig = {'kind':'absent', 'systemTrust':'not-tested'}
    cursor = 32
    for _ in range(count):
        cmd, length = struct.unpack_from('<II', image, cursor)
        require(length >= 8 and length % 8 == 0 and cursor+length <= 32+size, 'Load command overflow')
        field = image[cursor:cursor+length]
        if cmd == 0x32:
            platform, value, linked_sdk = struct.unpack_from('<III', field, 8)
            require(platform == 1 and deployment is None, 'Wrong or duplicate target OS')
            deployment, sdk = ver(value), ver(linked_sdk)
        elif cmd == 0x24:
            require(deployment is None, 'Duplicate macOS version load command')
            deployment, sdk = map(ver, struct.unpack_from('<II', field, 8))
        elif cmd in (0xc, 0x80000018, 0x8000001f, 0x20, 0x80000023, 0x8000001c, 0xe):
            pos = struct.unpack_from('<I', field, 8)[0]
            name = text_field(field, pos, length)
            if cmd == 0x8000001c:
                paths.append(name)
            else:
                libs.append({'name':name,'weak':cmd == 0x80000018})
        elif cmd == 0x1b:
            uuid = bytes(field[8:24]).hex()
        elif cmd == 0x1d:
            require(sig['kind'] == 'absent', 'Duplicate code signature')
            sig = signature(image, *struct.unpack_from('<II', field, 8))
        cursor += length
    require(cursor == 32+size and deployment and libs, 'Incomplete Mach-O')
    return dict(arch=CPUS[cpu], subtype=subtype, bytes=len(image), minimum=deployment, sdk=sdk, uuid=uuid,
                dependencies=libs, rpaths=paths, signature=sig)


def inspect_macho(data):
    image = memoryview(data)
    magic, count = struct.unpack_from('>II', image)
    if magic not in (0xcafebabe, 0xcafebabf):
        return [inspect_slice(image)]
    require(1 < count <= 16, 'Invalid Mach-O slice count')
    stride = 20 if magic == 0xcafebabe else 32
    spans, found = [], []
    for i in range(count):
        fields = struct.unpack_from('>IIIII' if stride == 20 else '>IIQQII', image, 8+i*stride)
        cpu, _, start, size, align = fields[:5]
        require(align <= 30 and start % (1 << align) == 0 and start >= 8+count*stride and
                32 <= size <= len(image)-start, 'Bad universal Mach-O range')
        require(all(end <= start or begin >= start+size for begin, end in spans), 'Overlapping Mach-O slices')
        spans.append((start, start+size))
        found.append(inspect_slice(image[start:start+size], cpu))
    require(len({s['arch'] for s in found}) == count, 'Repeated architecture')
    return found

def normalized(name):
    require(isinstance(name,str) and name and not re.search(r'[\x00-\x1f\\:]',name) and
            not name.startswith('/') and all(p not in ('', '.', '..') and p == p.rstrip('. ') for p in name.split('/')),
            'Unsafe path ' + repr(name))
    return unicodedata.normalize('NFC',name).casefold()


def fnv(buf):
    value = 0x811c9dc5
    for n in buf:
        value = ((value ^ n)*0x1000193) & 0xffffffff
    return f'{value:08x}'


def manifest(lookup, names, folder, wanted=None):
    # The hash in jsx/bootstrap.jsx orders its own entries; historical R26
    # and current Rust builds used different sorting methods.
    extension = 'com.local.dove.' + ('next' if folder=='DoveNext' else 'rust')
    xml = lookup('CSXS/manifest.xml')
    require(b'<!DOCTYPE' not in xml and len(xml)<1024*1024, 'Unexpected CEP XML')
    root = ET.fromstring(xml)
    require(root.get('ExtensionBundleId') == extension and root.get('ExtensionBundleVersion') == '3.4.0',
            'CEP identity mismatch')
    for el in ('ExtensionList/Extension','DispatchInfoList/Extension'):
        require([x.get('Id') for x in root.findall(el)] == [extension+'.panel'], 'CEP panel identity mismatch')
    require(root.find('ExtensionList/Extension').get('Version') == '3.4.0', 'CEP version mismatch')
    for tag, file in [('MainPath','index.html'),('ScriptPath','jsx/bootstrap.jsx')]:
        require(root.findtext('.//'+tag)=='./'+file and file in names,'CEP entry not found')
    for page in ('index.html','camera.html'):
        for file in re.findall(r'(?:src|href)="((?:js|css|img)/[^"]+)"',lookup(page).decode('utf-8')):
            require(file in names,'Missing asset '+file)
    boot='jsx/bootstrap.jsx'
    tables=re.findall(rb"var\s+TABLE\s*=\s*'([^']*)';",lookup(boot))
    require(len(tables)==1, 'Missing bootstrap table')
    table=tables[0]
    seen=set()
    for item in table.decode('ascii').split(';'):
        name,bound=item.split('=')
        require(name not in seen and name in names and not name.startswith('bin/'), 'Invalid bootstrap item')
        require(fnv(lookup(name))==bound, 'Bootstrap mismatch: '+name)
        seen.add(name)
    shared={n for n in names if not n.startswith('bin/')}
    require(seen | {boot} == shared and '.debug' not in names, 'Incomplete bootstrap table or debug file')
    content=fnv(table)
    if wanted:
        require(content==wanted.lower(),f'Actual content {content} differs from {wanted}')
    if folder=='DoveRust':
        for k in ('engine','audio','vision'):
            file='wasm/'+k+'.wasm'
            require(file in names and lookup(file).startswith(b'\0asm\x01\0\0\0'),'Wrong Wasm header '+file)
    return {'content':content,'bundleId':extension,'version':'3.4.0','shared':len(shared),
            'cepMinimum':root.find('.//RequiredRuntime').get('Version'),
            'afterEffectsManifestRange':root.find('.//Host').get('Version')}


def plain_files(folder):
    records={}
    normal=set()
    require(folder.is_dir() and not folder.is_symlink() and not os.path.isjunction(folder) if
            hasattr(os.path,'isjunction') else folder.is_dir() and not folder.is_symlink(), 'Expected plain folder')
    def walk(here):
        for leaf in sorted(here.iterdir()):
            rel=leaf.relative_to(folder).as_posix()
            key=normalized(rel)
            require(key not in normal, 'Repeated name '+rel)
            normal.add(key)
            require(not leaf.is_symlink() and not getattr(leaf, 'is_junction',lambda: False)(), 'Linked file '+rel)
            if leaf.is_dir():
                walk(leaf)
            else:
                require(leaf.is_file(),'Not regular: '+rel)
                records[rel]=file_hash(leaf)
    walk(folder)
    return records


def names_in(archive):
    unique=set()
    entries={}
    total=0
    for item in archive.infolist():
        name=item.orig_filename
        require(name==item.filename and not item.flag_bits & 1, 'Invalid or encrypted file')
        require(item.is_dir() or not name.endswith('/'), 'Wrong ZIP directory metadata')
        if item.is_dir():
            name=name[:-1]
        key=normalized(name)
        require(key not in unique, 'Duplicate or canonically identical filename '+name)
        unique.add(key)
        total+=item.file_size
        require(len(unique)<=5000 and item.file_size<300*1024**2 and total<1024**3, 'Archive limit exceeded')
        require(item.compress_type in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED), 'Unsupported compression')
        mode=item.external_attr>>16
        require(not (mode & 0o7022), 'Unsafe mode '+name)
        if item.is_dir():
            require(not stat.S_ISLNK(mode), 'Directory symlink')
        else:
            require(item.create_system==3 and stat.S_ISREG(mode), 'Expected Unix regular file '+name)
            entries[name]=item
    require(entries,'Empty archive')
    first={n.split('/')[0] for n in entries}
    prefix=next(iter(first))+'/' if len(first)==1 else ''
    entries={n[len(prefix):]:v for n,v in entries.items()}
    for name in entries:
        require(not any(str(p) in entries for p in PurePosixPath(name).parents),'ZIP path collision')
    return entries


def inspect_installer(data, payload, commands, folder):
    # This is a static inventory, never an endorsement of script behavior.
    code=data.decode('utf-8-sig')
    text='\n'.join([code,*commands.values()])
    dangerous=r'\bxattr\s+[^\n;]*-[a-zA-Z]*[dc]|\bspctl\s+.*--(?:master-)?disable|\bcsrutil\s+disable|\bsudo\s'
    require(not re.search(dangerous,text), 'Review unexpected system settings or quarantine change')
    expected=re.search(r'\bexpected\s*=\s*(\{.*?\})\s*[,;]',code,re.S)
    payload_match=None
    if expected:
        value=json.loads(expected.group(1),object_pairs_hook=unique_object)
        payload_match=(value == payload)
        require(payload_match,'Installer payload table drift')
    require(folder in code and 'darwin' in code,'Wrong installer target')
    mac_modes=('chmodSync' in code and ('0o755' in code or '0o700' in code))
    return {'payloadMatchesInstaller':payload_match,'sha256':digest(data),'entryPoints':sorted(commands),
            'setsExecutableInInstaller':mac_modes, 'mentionsDebugPreference':'PlayerDebugMode' in code,
            'interactivePreferencePrompt':'.question(' in code and 'isTTY' in code,
            'quarantineRemovalPattern':False,'runtimeActionsTested':False}


def audit(bundle, is_old, wanted=None, source=None):
    folder='DoveNext' if is_old else 'DoveRust'
    expected='1998a2e0' if is_old else wanted
    root=folder+'/'
    before=file_hash(bundle)
    if is_old:
        require(before==R26_ZIP,'Historical archive differs from R26 baseline')
    with zipfile.ZipFile(bundle) as archive:
        files=names_in(archive)
        def read(name, maximum=16*1024**2):
            entry=files[name]
            require(entry.file_size<=maximum,'Oversized '+name)
            return archive.read(entry)
        def product(name):
            return read(root+name)
        sums={}
        for line in read('SHA256SUMS.txt').decode('utf-8-sig').splitlines():
            h, key = line.split('  ',1)
            require(re.fullmatch('[A-Fa-f0-9]{64}',h) and key not in sums, 'Invalid sums')
            normalized(key)
            sums[key]=h.lower()
        require(set(sums)==set(files)-{'SHA256SUMS.txt'},'Inexact ZIP checksum coverage')
        arch={}
        checked={}
        for key, entry in files.items():
            mode=(entry.external_attr>>16) & 0o777
            binary=key[len(root):] if key.startswith(root) and key[len(root):] in (HELPER,ARM,INTEL) else None
            executable=bool(binary or key.endswith('.command'))
            require(mode==(0o755 if executable else 0o644),f'Wrong mode {oct(mode)} {key}')
            if binary:
                data=read(key,160*1024**2)
                arch[binary]=inspect_macho(data)
                sha=digest(data)
                del data
            else:
                h=hashlib.sha256()
                with archive.open(entry) as stream:
                    for chunk in iter(lambda: stream.read(512*1024),b''):
                        h.update(chunk)
                sha=h.hexdigest()
            require(key=='SHA256SUMS.txt' or sha==sums[key], 'File checksum changed '+key)
            checked[key]={'sha256':sha,'mode':oct(mode),'bytes':entry.file_size}
        payload={n[len(root):]:s for n,s in sums.items() if n.startswith(root)}
        runtime={n:s for n,s in payload.items() if n.startswith('bin/')}
        require(runtime==R26_RUNTIME,'Unrecognized bundled runtime or model revision')
        if source:
            actual=plain_files(source)
            require(actual=={n:s for n,s in payload.items() if not n.startswith('bin/')}, 'Shared sources differ')
        identity=manifest(product,set(payload),folder,expected)
        if is_old:
            require(len(payload)==75 and identity['shared']==68,'R26 inventory drift')
        pages=0
        for key, cpu in [(HELPER,{'arm64','x86_64'}),(ARM,{'arm64'}),(INTEL,{'x86_64'})]:
            require(cpu=={v['arch'] for v in arch[key]}, 'Missing native slice in '+key)
            for sl in arch[key]:
                for dep in [d['name'] for d in sl['dependencies']]+sl['rpaths']:
                    require(dep.startswith(('/usr/lib/','/System/Library/')) and '..' not in dep.split('/'),
                            'Non-system dependency '+dep)
                pages += sum(d['verifiedCodePages'] for d in sl['signature']['codeDirectories'])
        model=json.loads(product(MODEL+'Manifest.json'),object_pairs_hook=unique_object)
        parts=model['itemInfoEntries']
        require(parts[model['rootModelIdentifier']]['path']=='com.apple.CoreML/model.mlmodel', 'Invalid ML package root')
        require({p['path'] for p in parts.values()}=={'com.apple.CoreML/model.mlmodel','com.apple.CoreML/weights'},
                'Invalid ML package references')
        commands={key:read(key).decode('utf-8') for key in files if key.endswith('.command')}
        require(commands and all(code.startswith('#!/bin/sh\n') and '\r' not in code for code in commands.values()),
                'Invalid Mac entry script encoding')
        setup=inspect_installer(read('Installer/setup.cjs'),payload,commands,folder)
        qa=None
        if not is_old:
            qa=json.loads(read('MacQA/expected.json'),object_pairs_hook=unique_object)
            require(qa['identity']==identity and qa['payload']==payload, 'MacQA target or checksums differ')
            command=commands['Verify-Mac.command']
            require(sums['MacQA/coffee.png']==COFFEE, 'Wrong inference fixture')
            for key in ['MacQA/check.cjs','MacQA/expected.json','MacQA/coffee.png',root+ARM,root+INTEL]:
                require(sums[key] in command, 'Launcher lacks digest '+key)
            require('chmod' not in command and 'xattr -d' not in command,'Unexpected validation script writes')
            qa={'version':qa['schema'],'files':sorted(n for n in sums if n.startswith('MacQA/')),'executed':False}
        require(before==file_hash(bundle),'ZIP changed during audit')
        return {'schema':1,'kind':'static-zip','ok':True,'bundleSHA256':before,'payloadCount':len(payload),
                'folder':folder,'entries':len(files),'runtimeCount':len(runtime),'identity':identity,
                'slices':arch,'verifiedCodePages':pages,'model':model,'installer':setup,'macQA':qa,
                'sourceMatched':bool(source), 'files':checked,
                'notTested':['CMS trust','Gatekeeper','notarization','quarantine metadata after unpack',
                             'macOS installation','Vision or Core ML inference','CEP host','rendering and playback']}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('zip',type=Path)
    parser.add_argument('--out',type=Path,help='New JSON. Existing evidence is never replaced.')
    parser.add_argument('--r26',action='store_true',help='Historical R26 build instead of DoveRust')
    parser.add_argument('--source',type=Path,help='Compare all non-runtime plugin files to this directory')
    parser.add_argument('--content',help='Expected 8-digit bootstrap content ID')
    args=parser.parse_args()
    try:
        result=audit(args.zip,args.r26,args.content,args.source)
    except Exception as e:
        result={'schema':1,'kind':'static-zip','ok':False,'reason':type(e).__name__+': '+str(e)}
    if args.out:
        with args.out.open('x',encoding='utf8',newline='\n') as output:
            json.dump(result,output,ensure_ascii=False,indent=2)
            output.write('\n')
    print(json.dumps({k:v for k,v in result.items() if k not in ('slices','model','files')},ensure_ascii=True))
    sys.exit(0 if result['ok'] else 1)
