import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DEFAULT_TARGETS = ['src/components/admin', 'src/app/admin'];
const ALLOWLIST_VARS = new Set(['--tone', '--card-accent', '--dot-color', '--bar-pct']);
const ALLOWED_H1_FILES = new Set([
    'src/components/admin/Shared/AdminPageHeader.jsx',
    'src/components/admin/Shared/AdminHeader.jsx',
]);

function loadDefinedCssVars() {
    const defined = new Set(ALLOWLIST_VARS);
    const tokenFiles = ['src/styles/variables.css', 'src/styles/light-theme.css'];
    for (const rel of tokenFiles) {
        const full = path.join(ROOT, rel);
        if (!fs.existsSync(full)) continue;
        const src = fs.readFileSync(full, 'utf8');
        const matches = src.match(/--[\w-]+(?=\s*:)/g) || [];
        for (const m of matches) defined.add(m);
    }
    return defined;
}

function collectFiles(targets) {
    const out = [];
    function walk(p) {
        if (!fs.existsSync(p)) return;
        const stat = fs.statSync(p);
        if (stat.isDirectory()) {
            const base = path.basename(p);
            if (base === '__tests__' || base === 'node_modules' || base === '.next') return;
            for (const entry of fs.readdirSync(p)) {
                walk(path.join(p, entry));
            }
            return;
        }
        if (/\.test\.(js|jsx|ts|tsx)$/.test(p)) return;
        if (/\.(scss|jsx|js)$/.test(p)) out.push(p);
    }
    for (const t of targets) {
        walk(path.resolve(ROOT, t));
    }
    return out;
}

/**
 * Strip block comments (/* ... * /) and line comments (// ...) while preserving line numbers
 * and avoiding stripping `https://` or `http://` inside strings.
 */
function stripCommentsPreserveLines(src) {
    let stripped = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
    stripped = stripped.replace(/(^|[ \t])\/\/[^\n]*/g, '$1');
    return stripped;
}

function lintFile(filePath, definedVars) {
    const rel = path.relative(ROOT, filePath).replace(/\\/g, '/');
    const raw = fs.readFileSync(filePath, 'utf8');
    const clean = stripCommentsPreserveLines(raw);
    const lines = clean.split(/\r?\n/);
    const violations = [];

    const isScss = filePath.endsWith('.scss');
    const isJsx = /\.(jsx|js)$/.test(filePath);
    const isAdminPage = /^src\/app\/admin\/.*\/page\.jsx$/.test(rel) || rel === 'src/app/admin/page.jsx';

    let h1Count = 0;

    lines.forEach((line, idx) => {
        const lineNum = idx + 1;
        const trimmed = line.trim();

        if (isScss) {
            // 1. no-hardcoded-color: hex or rgb/rgba
            if (/#[0-9a-fA-F]{3,8}\b/.test(line) || /\brgba?\s*\(/i.test(line)) {
                violations.push({ rel, lineNum, rule: 'no-hardcoded-color', snippet: trimmed });
            }

            // 2. no-fixed-font-size
            const fsMatch = line.match(/font-size\s*:\s*([^;]+)/);
            if (fsMatch) {
                const val = fsMatch[1].trim();
                if (val !== 'inherit' && !val.startsWith('var(--font-')) {
                    violations.push({ rel, lineNum, rule: 'no-fixed-font-size', snippet: trimmed });
                }
            }

            // 3. no-raw-font-weight
            const fwMatch = line.match(/font-weight\s*:\s*([^;]+)/);
            if (fwMatch) {
                const val = fwMatch[1].trim();
                if (val !== 'inherit' && !/^var\(--font-weight-(regular|medium|bold)\)$/.test(val)) {
                    violations.push({ rel, lineNum, rule: 'no-raw-font-weight', snippet: trimmed });
                }
            }

            // 4. no-manual-breakpoint
            if (/@media\s*\(\s*(max|min)-width/i.test(line)) {
                violations.push({ rel, lineNum, rule: 'no-manual-breakpoint', snippet: trimmed });
            }
        }

        if (isJsx) {
            // 5. no-page-inline-style
            if (isAdminPage && /style=\{\{/.test(line)) {
                violations.push({ rel, lineNum, rule: 'no-page-inline-style', snippet: trimmed });
            }

            // 6. no-ui-emoji
            if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(line)) {
                violations.push({ rel, lineNum, rule: 'no-ui-emoji', snippet: trimmed });
            }

            // 7. no-browser-dialog
            if (/\balert\s*\(/.test(line) || /\b(?:window\.)?confirm\s*\(/.test(line)) {
                violations.push({ rel, lineNum, rule: 'no-browser-dialog', snippet: trimmed });
            }

            // 8. single-header-h1
            const h1Matches = line.match(/<h1(?=[\s>])/g);
            if (h1Matches) {
                h1Count += h1Matches.length;
                if (!ALLOWED_H1_FILES.has(rel)) {
                    violations.push({ rel, lineNum, rule: 'single-header-h1', snippet: trimmed });
                }
            }
        }

        // 9. no-undefined-token
        const varRegex = /var\(\s*(--[\w-]+)/g;
        let vm;
        while ((vm = varRegex.exec(line)) !== null) {
            const token = vm[1];
            if (!definedVars.has(token)) {
                violations.push({ rel, lineNum, rule: 'no-undefined-token', snippet: `${token} in "${trimmed}"` });
            }
        }
    });

    if (isJsx && h1Count > 1 && ALLOWED_H1_FILES.has(rel)) {
        violations.push({ rel, lineNum: 1, rule: 'single-header-h1', snippet: `Multiple <h1> tags (${h1Count})` });
    }

    return violations;
}

const args = process.argv.slice(2);
const targets = args.length > 0 ? args : DEFAULT_TARGETS;
const definedVars = loadDefinedCssVars();
const files = collectFiles(targets);

let allViolations = [];
for (const file of files) {
    allViolations = allViolations.concat(lintFile(file, definedVars));
}

if (allViolations.length === 0) {
    console.log(`check-admin-ui: 0 violations across ${files.length} files.`);
    process.exit(0);
}

for (const v of allViolations) {
    console.log(`${v.rel}:${v.lineNum} [${v.rule}] ${v.snippet}`);
}
console.log(`\ncheck-admin-ui: ${allViolations.length} violation(s) across ${files.length} files.`);
process.exit(1);
