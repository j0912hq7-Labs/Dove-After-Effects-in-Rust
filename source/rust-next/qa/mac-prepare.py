#!/usr/bin/env python3
"""Add the offline, self-contained Mac verification kit to an unsealed ZIP stage."""
import argparse
import json
import os
from pathlib import Path
import re
import runpy

HERE=Path(__file__).resolve().parent
a=runpy.run_path(str(HERE/'mac-audit.py'))
require=a['require']
digest=a['digest']


def generated(stage,content):
    require(re.fullmatch('[0-9a-f]{8}',content),'Expected a sealed 8-digit content ID')
    root=stage/'DoveRust'
    require(stage.is_dir() and not stage.is_symlink() and not getattr(stage,'is_junction',lambda:False)(),
            'Stage must be a normal directory')
    require(not (stage/'SHA256SUMS.txt').exists(),'Generate the package checksum table last')
    payload=a['plain_files'](root)
    identity=a['manifest'](lambda path:(root/path).read_bytes(),set(payload),'DoveRust',content)
    require({k:h for k,h in payload.items() if k.startswith('bin/')}==a['R26_RUNTIME'],
            'Unrecognized runtime, model or license file')
    coffee=(HERE/'mac-coffee.png').read_bytes()
    require(digest(coffee)==a['COFFEE'],'Unexpected QA fixture')
    cli=(HERE/'mac-check.cjs').read_text(encoding='utf-8').encode('utf-8')
    notes=(HERE/'mac-guide.md').read_text(encoding='utf8').encode('utf8')
    expected={'schema':'dove-mac-check-v1','folder':'DoveRust','identity':identity,'payload':payload,
              'fixture':{'name':'coffee.png','sha256':a['COFFEE'],'width':600,'height':400},
              'minimumBackendMajor':14,'node':'v22.14.0','kit':digest(cli)}
    table=(json.dumps(expected,ensure_ascii=False,sort_keys=True,indent=2)+'\n').encode('utf8')
    command=(HERE/'mac-launch.command.in').read_text(encoding='utf8')
    values={'SCRIPT':digest(cli), 'TABLE':digest(table),'FIXTURE':digest(coffee),'CONTENT':content,
            'ARM':payload[a['ARM']],'X64':payload[a['INTEL']]}
    for key,value in values.items():
        token='@'+key+'@'
        require(command.count(token)==1,'Missing or duplicate token '+token)
        command=command.replace(token,value)
    require(not re.search(r'@[A-Z]+@',command) and command.startswith('#!/bin/sh\n'),'Incomplete launcher')
    return {'MacQA/check.cjs':cli, 'MacQA/expected.json':table, 'MacQA/coffee.png':coffee, 'MacQA/README.md':notes,
            'Verify-Mac.command':command.encode('utf8')}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('stage',type=Path)
    parser.add_argument('--content',required=True)
    o=parser.parse_args()
    stage=o.stage.absolute()
    for name in ('MacQA','Verify-Mac.command'):
        require(not os.path.lexists(stage/name),'Remove no existing evidence. Use a fresh unsealed stage.')
    additions=generated(stage,o.content.lower())
    (stage/'MacQA').mkdir(mode=0o755)
    for rel,data in additions.items():
        mode=0o755 if rel.endswith('.command') else 0o644
        fd=os.open(stage/rel,os.O_CREAT|os.O_EXCL|os.O_WRONLY|getattr(os,'O_BINARY',0),mode)
        with os.fdopen(fd,'wb') as stream:
            stream.write(data)
        require(a['file_hash'](stage/rel)==digest(data),'Readback failed '+rel)
    print(json.dumps({'content':o.content,'files':{k:digest(v) for k,v in additions.items()}}))


if __name__=='__main__':
    main()
