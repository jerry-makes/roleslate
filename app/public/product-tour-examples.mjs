const examples = {
  home:['产品运营（准备投递）','查看进展','岗位已进入准备投递阶段。'],
  jobs:['产品运营实习生（杭州）','查看岗位','职责：整理用户反馈，跟进产品数据。','收藏','已收藏'],
  sources:['示例企业招聘官网','查看同步记录','最近一次读取成功，新增 2 个岗位。'],
  roles:['数据分析','查看方向','这份工作需要核对业务数据。课程项目里整理报名表的经历可以作为例子。'],
  profile:['校园活动复盘（项目经历）','查看经历','负责整理报名数据，复盘后将签到等待时间缩短了 10 分钟。'],
  resumes:['产品运营简历（第 2 版）','查看版本','第 2 版加入了活动复盘项目。第 1 版也可以打开查看。'],
  follow:['产品运营（准备投递）','查看进展','当前阶段：准备投递。','记录已投递','已投递'],
  calendar:['周三 14:00 产品运营面试','查看安排','14:00–14:30，准备项目复盘。','标记完成','已完成'],
  mail:['产品运营面试邀请','阅读邮件','请于周三 14:00 参加线上面试。关联岗位：产品运营。'],
  assistant:['面试时怎么介绍校园活动复盘？','查看回复','先说你负责哪一部分，再讲你怎么核对报名数据、发现了什么。'],
  automations:['检查临近日程及截止日期','查看运行记录','周五 18:00 运行完成，找到了 2 项即将到期的安排。'],
  analysis:['产品运营岗位判断','查看待核实事项','要求：能做活动复盘。待核实：是否有独立分析报名数据的经历。'],
  settings:['界面问题：搜索按钮没有响应','查看排查记录','位置：岗位池。预期：按条件显示岗位。实际：点击后列表没有更新。'],
  ai:['演示连接（文本模型）','查看模型','该连接配置了一个文本模型。']
};

export function updateTourInventory(id,count,eligible=true) {
  const main=document.querySelector('main');
  if(!main)return;
  const value=Number.isSafeInteger(count)&&count>=0&&eligible?String(count):'';
  if(main.dataset.tourInventory===id && main.dataset.tourCount===value)return;
  main.dataset.tourInventory=id;
  main.dataset.tourCount=value;
  document.dispatchEvent(new Event('tour-inventory-changed'));
}

function eligible(id) {
  const main=document.querySelector('main');
  return main?.dataset.pageRead==='ready' && main.dataset.tourInventory===id && main.dataset.tourCount==='0' &&
    !main.querySelector('[data-load-state="error"],[data-load-error="true"],[aria-busy="true"]') &&
    ![...main.querySelectorAll('input[type=search],input[placeholder*="搜索"]')].some(el=>el.getClientRects().length&&el.value.trim());
}

export function attachTourExample(id,popover,signal,refresh) {
  if (!id||!examples[id])return;
  let panel;
  const render=()=>{
    if(!eligible(id)){if(panel){panel.remove();panel=null;refresh();}return;}
    if(panel)return;
    const [title,action,body,change,changed]=examples[id];
    panel=document.createElement('section');panel.className='workbench-tour-example';panel.setAttribute('aria-label','示例');
    const label=document.createElement('strong');label.textContent='示例';
    const record=document.createElement('span');record.textContent=title;
    const detail=document.createElement('details'),summary=document.createElement('summary'),info=document.createElement('p');
    summary.textContent=action;info.textContent=body;detail.append(summary,info);
    if(change){
      const button=document.createElement('button');button.type='button';button.textContent=change;button.setAttribute('aria-pressed','false');
      button.onclick=()=>{const pressed=button.getAttribute('aria-pressed')==='true';button.setAttribute('aria-pressed',String(!pressed));button.textContent=pressed?change:changed;};
      detail.append(button);
    }
    detail.addEventListener('toggle',refresh,{signal});
    panel.append(label,record,detail);popover.footer.before(panel);refresh();
  };
  document.addEventListener('tour-inventory-changed',render,{signal});
  document.addEventListener('input',render,{signal});
  signal.addEventListener('abort',()=>panel?.remove(),{once:true});
  render();
}

export function showResumeExample(lesson, state, popover) {
  if (!lesson) return;
  const panel = document.createElement('section');
  panel.className = 'workbench-tour-example';
  panel.setAttribute('aria-label','示例');
  const add = (tag, text, parent = panel) => {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  };
  add('strong', '示例');
  if (lesson === 'role') {
    const label = add('label','期望岗位');
    const input = add('input','',label);
    input.value = state.role;
    input.oninput = () => { state.role = input.value; state.saved = false; };
  } else if (lesson === 'reference') {
    const label = add('label','');
    const input = add('input','',label);
    input.type = 'checkbox';
    input.checked = state.reference;
    label.append('引用：校园活动复盘');
    input.onchange = () => { state.reference = input.checked; state.saved = false; };
  } else if (lesson === 'preview') {
    add('span',state.role || '简历');
    const sections = ['教育经历　信息管理专业'];
    if (state.reference) sections.push('项目经历　校园活动复盘');
    for (const section of sections) add('p',section);
  } else if (lesson === 'save') {
    const save = add('button',state.saved ? '已保存示例' : '保存示例');
    save.type = 'button';
    save.onclick = () => { state.saved = true; save.textContent = '已保存示例'; };
  } else {
    const details = add('details','');
    add('summary','导出预览',details);
    add('p',state.role || '简历',details);
  }
  popover.footer.before(panel);
}
