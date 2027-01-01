import tokens from '../../../design-system/tokens.css?raw';
import components from '../../../design-system/components/bundle.css?raw';

// Only the shared controls and layout. Leave the external font import out.
const parts = components.split(/\/\* ---------- /);
const used = parts.filter(part => /^(base|Button|Action button|TopNav|SideToc|CodeBlock)\b/.test(part));

export function GET() {
  return new Response([tokens, ...used.map(part => '/* ---------- ' + part)].join('\n'), {
    headers: { 'Content-Type': 'text/css' },
  });
}
