// 两份产物：后台是普通的 Node 模块；页面按 DSH 客户端模块系统要求的格式打包。
import { readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Rolldown } from 'tsdown';

const { name } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { name: string };
const CSS_PREFIX = '\0css:';
const ROOT = fileURLToPath(new URL('.', import.meta.url));

/**
 * `import css from './x.css?inline'` 得到样式文本。虚拟 id 不能以 .css 结尾，否则 tsdown 会接管。
 * id 会原样出现在产物注释里，所以用相对路径，不带本机目录。
 */
const inlineCss: Rolldown.Plugin = {
  name: 'inline-css',
  resolveId(source, importer) {
    if (!source.endsWith('.css?inline') || !importer) return null;
    const file = resolve(dirname(importer), source.slice(0, -'?inline'.length));
    return `${CSS_PREFIX}${relative(ROOT, file).replaceAll('\\', '/')}.mjs`;
  },
  load(id) {
    if (!id.startsWith(CSS_PREFIX)) return null;
    const file = resolve(ROOT, id.slice(CSS_PREFIX.length, -'.mjs'.length));
    this.addWatchFile(file);
    return `export default ${JSON.stringify(readFileSync(file, 'utf8'))};`;
  },
};

export default defineConfig([
  {
    entry: { index: 'src/index.ts', skill: 'src/skill.ts' },
    outDir: 'lib',
    format: 'esm',
    platform: 'node',
    target: 'node22',
    fixedExtension: false,
    dts: false,
  },
  {
    entry: { client: 'src/client/index.tsx' },
    outDir: 'lib',
    format: 'cjs',
    platform: 'neutral',
    target: 'es2024',
    dts: false,
    plugins: [inlineCss],
    // React 用页面提供的那一份，不打进包里。
    deps: { neverBundle: ['react', 'react/jsx-runtime'] },
    outExtensions: () => ({ js: '.js' }),
    banner: {
      js: `window.__ModuleLoader__.load({ id: ${JSON.stringify(name)}, factory(require) {\nconst module = { exports: {} };\nconst exports = module.exports;`,
    },
    footer: { js: 'return module.exports;\n} });' },
  },
]);
