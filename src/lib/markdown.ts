import { Marked } from 'marked';
import katex from 'katex';
import hljs from 'highlight.js/lib/core';
import typescript from 'highlight.js/lib/languages/typescript';
import javascript from 'highlight.js/lib/languages/javascript';
import python from 'highlight.js/lib/languages/python';
import sql from 'highlight.js/lib/languages/sql';
import rust from 'highlight.js/lib/languages/rust';
import bash from 'highlight.js/lib/languages/bash';
import json from 'highlight.js/lib/languages/json';
import go from 'highlight.js/lib/languages/go';

hljs.registerLanguage('ts', typescript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('js', javascript);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('python', python);
hljs.registerLanguage('py', python);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('rs', rust);
hljs.registerLanguage('bash', bash);
hljs.registerLanguage('sh', bash);
hljs.registerLanguage('json', json);
hljs.registerLanguage('go', go);

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderLatex(expr: string, displayMode: boolean): string {
  try {
    return katex.renderToString(expr.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  } catch {
    return `<code>${escapeHtml(expr)}</code>`;
  }
}

export interface RenderMarkdownOptions {
  enableWikilinks?: boolean;
}

export function renderRichMarkdown(input: string, options: RenderMarkdownOptions = {}): string {
  if (!input) return '';
  const { enableWikilinks = true } = options;

  // Hold math, code fences, and wikilinks in tokens so Marked doesn't alter LaTeX underscores or brackets.
  const mathTokens: string[] = [];
  const stashMath = (html: string): string => {
    const idx = mathTokens.push(html) - 1;
    return `@@RECALL_MATH_${idx}@@`;
  };

  const codeSegments: string[] = [];
  let working = input.replace(/```[\s\S]*?```|`[^`\n]+`/g, (match) => {
    const idx = codeSegments.push(match) - 1;
    return `@@RECALL_CODE_${idx}@@`;
  });

  working = working.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr: string) => stashMath(renderLatex(expr, true)));
  working = working.replace(/(^|[^\\$])\$([^\n$]+?)\$/g, (_, prefix: string, expr: string) => {
    return `${prefix}${stashMath(renderLatex(expr, false))}`;
  });

  if (enableWikilinks) {
    working = working.replace(/\[\[([^\[\]]+)\]\]/g, (_, inner: string) => {
      const [rawTarget, rawLabel] = inner.split('|');
      const target = (rawTarget ?? '').trim();
      const label = (rawLabel ?? target).trim();
      if (!target) return '';
      const encoded = encodeURIComponent(target);
      return stashMath(
        `<button type="button" class="wikilink" data-wikilink="${escapeHtml(encoded)}">${escapeHtml(label)}</button>`
      );
    });
  }

  working = working.replace(/@@RECALL_CODE_(\d+)@@/g, (_, rawIdx: string) => codeSegments[Number(rawIdx)] ?? '');

  const renderer = new Marked({
    gfm: true,
    breaks: true,
    renderer: {
      html({ text }) {
        return escapeHtml(text);
      },
      code({ text, lang }) {
        const language = (lang ?? '').trim().toLowerCase();
        const highlighted =
          language && hljs.getLanguage(language)
            ? hljs.highlight(text, { language }).value
            : escapeHtml(text);
        const langClass = language ? ` language-${escapeHtml(language)}` : '';
        return `<pre><code class="hljs${langClass}">${highlighted}</code></pre>`;
      },
      link({ href, title, tokens }) {
        const text = this.parser.parseInline(tokens);
        const safeHref = /^(https?:|mailto:|\/|#)/i.test(href) ? href : '#';
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
        const external = /^https?:/i.test(safeHref) ? ' target="_blank" rel="noopener noreferrer"' : '';
        return `<a href="${escapeHtml(safeHref)}"${titleAttr}${external}>${text}</a>`;
      },
    },
  });

  const html = renderer.parse(working) as string;
  return html.replace(/@@RECALL_MATH_(\d+)@@/g, (_, rawIdx: string) => mathTokens[Number(rawIdx)] ?? '');
}
