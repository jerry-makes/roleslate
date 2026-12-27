import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {mountView} from './mount-rows';

interface Guide {
  name: string;
  key: string;
  trouble: string;
  model: string;
  console?: string;
  docs?: string;
}
type Guides = Record<string,Guide>;

function Links({guide, tutorial = false}: {guide: Guide; tutorial?: boolean}) {
  if (!guide.console && !guide.docs) return null;
  return <div className="ai-config-actions">
    {guide.console && <a className="workbench-text-link" href={guide.console} target="_blank" rel="noopener noreferrer">
      {tutorial ? '打开 API 控制台' : 'API 控制台'}
    </a>}
    {guide.docs && <a className="workbench-text-link" href={guide.docs} target="_blank" rel="noopener noreferrer">
      {tutorial ? '查看官方文档' : '官方文档'}
    </a>}
  </div>;
}

function ProviderHelp({guide,editing}: {guide: Guide; editing:boolean}) {
  return <>
    <summary>配置说明</summary>
    <Links guide={guide}/>
    <p>{guide.key}</p>
    <p>{guide.model}</p>
    <p>{guide.trouble}</p>
    <p>请只在 API Key 框填写密钥。密钥在本机加密保存，编辑时留空可沿用原密钥。</p>
    <p>{editing ? '此处只更新这条连接。要使用其他账号，请点「添加连接」。保存不运行能力测试。' :
      '不选模型时只保存连接。选好模型后保存会立即启用。保存不运行能力测试。'}</p>
  </>;
}

function Steps({guide}: {guide: Guide}) {
  return <div className="ai-config-tutorial">
    <section className="ai-config-tutorial-step">
      <h3>{'1. 获取 '+guide.name+' 的 API Key'}</h3>
      <p>{guide.key}</p>
      <Links guide={guide} tutorial/>
      <p>密钥只填在本机的 API Key 框内，请勿发送到聊天或截图中。</p>
    </section>
    <section className="ai-config-tutorial-step">
      <h3>2. 添加连接</h3>
      <p>在「服务连接」点「添加连接」，选择服务商并粘贴密钥。可直接保存连接，不会切换当前模型。</p>
      <p>如需自定义接口地址或接入协议，展开「高级设置」。已有连接可点「编辑连接」更新密钥。</p>
    </section>
    <section className="ai-config-tutorial-step">
      <h3>3. 选择模型并保存</h3>
      <p>打开「当前模型」，选择服务商，再选型号和可用强度，点「保存」启用。下方列表用于管理连接。添加连接时也可以选好模型，一次保存并启用。</p>
      <p>{guide.model}</p>
    </section>
    <section className="ai-config-tutorial-step">
      <h3>4. 按需排查</h3>
      <p>{guide.trouble}</p>
      <p>已保存连接后，选好模型和强度就能点「测试能力」，无需先启用。测试只发送固定内容，可能计入服务商用量。</p>
    </section>
  </div>;
}

function GuidePicker({guides,initial}: {guides:Guides; initial:string}) {
  const [selected,setSelected] = useState(guides[initial] ? initial : 'custom');
  return <>
    <label className="ai-config-field">
      <span>服务商</span>
      <select name="tutorialProvider" defaultValue={selected} onChange={event=>setSelected(event.currentTarget.value)}>
        {Object.entries(guides).map(([id,guide])=><option value={id} key={id}>{guide.name}</option>)}
      </select>
    </label>
    <Steps guide={guides[selected]}/>
  </>;
}

export function mountConfigurationGuide(host:HTMLElement, guides:Guides, provider='deepseek') {
  return mountView(host,<GuidePicker guides={guides} initial={provider}/>);
}

// The native details element and credential fields stay mounted. Only the
// guidance inside the disclosure changes with the selected provider.
export function mountProviderHelp(host:HTMLDetailsElement, guides:Guides, editing:boolean) {
  const root=createRoot(host);
  return {
    select(id:string) {
      flushSync(()=>root.render(<ProviderHelp key={id} guide={guides[id] ?? guides.custom} editing={editing}/>));
    },
    release:()=>root.unmount()
  };
}
