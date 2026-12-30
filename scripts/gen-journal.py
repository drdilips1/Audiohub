# Refresh the Journal look from the work branch: run from the repo root on release-next,
#   python3 scripts/gen-journal.py origin/work   (after rm -rf src/journal), then lint + build.
# Builds src/journal/ from the work branch: every file that differs from this branch, plus every
# file that (transitively) imports one, so the Journal tree never mixes in Classic screens.
import subprocess, re, os, posixpath, sys
REF = sys.argv[1] if len(sys.argv) > 1 else 'origin/work'
def git(*a): return subprocess.run(['git', *a], capture_output=True, text=True, check=True).stdout
work_files = set(git('ls-tree', '-r', '--name-only', REF, 'src').split())
work_files = {f for f in work_files if not f.startswith('src/journal/')}
diff = set(git('diff', '--name-only', 'HEAD', REF, '--', 'src').split())
D = {f for f in diff if f in work_files}
SPEC = re.compile(r"""(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}/[^'"]+)\2""")
content = {f: git('show', f'{REF}:{f}') for f in work_files if re.search(r'\.(jsx?|css)$', f)}
def resolve(f, spec):
    base = posixpath.normpath(posixpath.join(posixpath.dirname(f), spec.split('?')[0]))
    for c in (base, base + '.js', base + '.jsx', base + '/index.js', base + '/index.jsx'):
        if c in work_files: return c
    return None
deps = {f: {resolve(f, m.group(3)) for m in SPEC.finditer(s)} - {None} for f, s in content.items()}
J = set(D)
while True:
    add = {f for f, ds in deps.items() if f not in J and ds & J}
    if not add: break
    J |= add
FROM_HERE = {'src/components/whats-new.jsx', 'src/components/app-icon.jsx'}
out = 0
for f in sorted(J):
    # Shared with Classic (same text, same switches): taken from this branch, not from work.
    s = open(f).read() if f in FROM_HERE else git('show', f'{REF}:{f}')
    def fix(m):
        t = resolve(f, m.group(3))
        if t is not None and t in J: return m.group(0)
        tgt = posixpath.normpath(posixpath.join(posixpath.dirname(f), m.group(3)))
        rel = posixpath.relpath(tgt, posixpath.dirname('src/journal/' + f[4:]))
        if not rel.startswith('.'): rel = './' + rel
        return m.group(1) + m.group(2) + rel + m.group(2)
    if re.search(r'\.(jsx?|css)$', f): s = SPEC.sub(fix, s)
    dst = 'src/journal/' + f[4:]
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    open(dst, 'w').write(s); out += 1
# The Look switch in the Journal tree's Settings (Classic's has the same row).
p = 'src/journal/screens/Settings.jsx'
cls = open('src/screens/Settings.jsx').read()
a = '        {canPickIcon() && <AppIconPicker />}'
end = cls.index('\n        </div>\n', cls.index('<div class="chips">', cls.index('<b>Look</b>'))) + len('\n        </div>\n')
row = cls[cls.index(a):end]
x = open(p).read()
x = x.replace(a + '\n', row, 1)
i = x.index('\nimport ')
x = x[:i] + "\nimport { lookNow, setLook } from '../../lib/look.js';" + x[i:]
open(p, 'w').write(x)
print(f'differing {len(D)}, journal tree {out} files')
