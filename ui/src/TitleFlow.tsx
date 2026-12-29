import {Fragment} from 'react';

// Limit segmentation to short display text. Never insert characters into the
// original label: wbr provides a break opportunity without changing a selection.
const words = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('zh-CN', {granularity: 'word'}) : null;

function chinese(run: string) {
  if (!words || run.length <= 4) return run;
  const groups: string[] = [];
  for (const {segment} of words.segment(run)) {
    const last = groups.at(-1);
    // Consecutive single characters and a one-character suffix belong together.
    if (segment.length === 1 && last?.length === 1) groups[groups.length-1] += segment;
    else groups.push(segment);
  }
  if (groups.length > 1 && groups.at(-1)!.length === 1) {
    const suffix = groups.pop()!;
    groups[groups.length-1] += suffix;
  }
  return groups.map((part,i) => <Fragment key={i}>{i > 0 && <wbr/>}{part}</Fragment>);
}

// An inline quantity can move to the next line as a box, so include its
// brackets and punctuation. A box wider than the column can still wrap inside.
const number = String.raw`\d+(?:[.,]\d+)*`;
const unit = '[%％]|万元|小时|分钟|个月|周|天|秒|年|月|日|元|个|家|期|份|条|人|场|次|项|页|组|位|倍|封|轮|名';
const money = String.raw`[¥￥$€£][ \t]*`;
const quantity = new RegExp(
  String.raw`([（【“‘(]*(?:(?:第[ \t]*)?(?:${money})?${number}[ \t]*(?:${unit})|${money}${number})(?!\d)[，。！？、：；）】”’),.!?]*)`, 'u'
);

export function titleText(text: string) {
  if (!text || text.length > 96 || !words) return text;
  return text.split(quantity).map((part, i) => {
    if (i % 2) return <span key={i} className="reading-quantity">{part}</span>;
    return part.split(/(\p{Script=Han}{2,}|[ \t]+·)/u).map((run, j) => {
      if (j % 2 === 0) return run;
      if (run.endsWith('·')) return <span key={j} className="reading-separator">{run}</span>;
      return <span key={j} className="reading-words">{chinese(run)}</span>;
    });
  });
}

export function titleMatches(parts: {text: string; match: boolean}[]) {
  return parts.map(({text,match},i) => match
    ? <mark className="workbench-search-match" key={i}>{titleText(text)}</mark>
    : titleText(text));
}
