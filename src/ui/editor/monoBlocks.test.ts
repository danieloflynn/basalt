import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { ensureSyntaxTree } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { frontmatter } from './frontmatter';
import { monoBlockLines } from './monoBlocks';

function lines(doc: string): number[] {
  const state = EditorState.create({
    doc,
    extensions: [markdown({ base: markdownLanguage, extensions: [frontmatter] })],
  });
  ensureSyntaxTree(state, state.doc.length, 5000);
  return [...monoBlockLines(state)].sort((a, b) => a - b);
}

describe('monoBlockLines', () => {
  it('covers a fenced code block, fences included', () => {
    expect(lines('prose\n\n```js\nconst x = 1;\n```\n\nmore')).toEqual([3, 4, 5]);
  });

  it('covers GFM pipe tables', () => {
    expect(lines('intro\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\nafter')).toEqual([3, 4, 5]);
  });

  it('leaves prose, lists and inline code proportional', () => {
    expect(lines('# Title\n\n- item with `code`\n\nplain text')).toEqual([]);
  });
});
