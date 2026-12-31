type Review = {
  fields: string[];
  empty: string;
  keep?: () => void;
};

type Options = {
  message: string;
  apply: string;
  load: () => Promise<Review | undefined>;
};

let sequence = 0;

// Both hosts are live paragraphs. Keep their text readable and use native
// buttons so inspecting another revision never submits the enclosing form.
export function revisionReview(status: HTMLElement, options: Options) {
  const root = document.createElement('span');
  root.className = 'revision-review';
  const row = document.createElement('span');
  row.className = 'revision-row';
  const label = document.createElement('span');
  label.className = 'revision-label';
  for (const phrase of options.message.split(/(?<=，)/u)) {
    const group = document.createElement('span');
    group.textContent = phrase;
    label.append(group);
  }
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'secondary revision-toggle';
  toggle.textContent = '查看差异';
  const area = document.createElement('span');
  area.id = 'revision-details-' + ++sequence;
  area.className = 'revision-diff';
  area.hidden = true;
  toggle.setAttribute('aria-controls', area.id);
  toggle.setAttribute('aria-expanded', 'false');
  row.append(label, toggle);
  root.append(row, area);
  status.replaceChildren(root);
  root.scrollIntoView({block: 'nearest'});

  let generation = 0;
  toggle.onclick = async () => {
    const token = ++generation;
    area.hidden = !area.hidden;
    toggle.setAttribute('aria-expanded', String(!area.hidden));
    toggle.textContent = area.hidden ? '查看差异' : '收起差异';
    area.replaceChildren();
    if (area.hidden) return;
    area.textContent = '正在读取…';
    try {
      const result = await options.load();
      if (token !== generation || !root.isConnected) return;
      if (!result) {
        area.textContent = '内容已变化，请收起后重新核对。';
        return;
      }
      const list = document.createElement('span');
      list.className = 'revision-fields';
      for (const text of result.fields) {
        const line = document.createElement('span');
        line.className = 'revision-field';
        line.textContent = text;
        list.append(line);
      }
      if (!list.childElementCount) list.textContent = result.empty;
      area.replaceChildren(list);
      if (result.keep) {
        const keep = document.createElement('button');
        keep.type = 'button';
        keep.className = 'secondary revision-keep';
        keep.textContent = options.apply;
        keep.onclick = () => {
          if (token === generation && root.isConnected) result.keep?.();
        };
        area.append(keep);
      }
      root.scrollIntoView({block: 'nearest'});
    } catch {
      if (token !== generation || !root.isConnected) return;
      area.hidden = true;
      area.replaceChildren();
      toggle.setAttribute('aria-expanded', 'false');
      toggle.textContent = '读取失败，重新核对';
    }
  };
}
