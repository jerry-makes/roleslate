import {randomUUID} from 'node:crypto';
import {analyzeProfileJob} from '../app/profile-analysis.mjs';
import {buildWorkspaceModel} from '../app/workspace.mjs';
import {addCertificate,addExperience,addSkill,addUserFact,emptyProfile,savePersonalInformation} from '../app/profile.mjs';
import {normalizeJobOpportunity} from '../app/job-opportunities.mjs';
import {createAIModels} from '../app/ai-models.mjs';
import {createWorkbenchService} from '../app/workbench-service.mjs';
import {createAssistantDocuments} from '../app/assistant-documents.mjs';
import {createJobAgent} from '../app/job-agent.mjs';
import {explorationFromOutput,explorationInput,explorationSnapshot} from '../app/role-exploration.mjs';
import {prepareWorkAction} from '../app/assistant-data.mjs';

const DEMO_HOST='workbench-roadmap.example.invalid';
const roadmapUrl=path=>'https://'+DEMO_HOST+'/'+path;
export const roadmapOffline=async()=>{throw Error('roadmap_offline')};

const isoDays=(n=0)=>new Date(Date.now()+n*86400000).toISOString();
const titles=['AI 产品助理','数据运营专员','测试工程师','用户研究助理','产品运营实习生','实施顾问','内容策划','项目助理','数据分析实习生','业务分析师','客户成功专员','应用开发工程师'];
const companies=['青岚数字实验室','纸舟软件','松间互动','星栈研究所','潮汐数据','鹿灯创意','北窗系统','木云工作室'];
const cities=['浙江杭州','浙江温州','上海','北京','广东深圳','四川成都','湖北武汉','江苏南京','陕西西安','重庆','福建厦门','湖南长沙','山东青岛','辽宁大连','云南昆明','广西南宁','安徽合肥'];
const scenario=['active','active','unknown','closed','paused','expired'];
const sourceId=i=>'demo-board-'+i;
const boardUrl=i=>roadmapUrl('careers/board-'+i);
const boards=Array.from({length:14},(_,i)=>({id:sourceId(i),name:(companies[i%companies.length]??'演示机构')+' · '+['企业招聘','校园公告','人才平台'][i%3]+(i>=8?' · 分站':''),sourceUrl:boardUrl(i),sourceType:'api',adapterId:'roadmap',catalogManaged:true,category:['企业官网','校招公告','招聘平台'][i%3],limits:{runMs:20000,intervalMs:0}}));
const posting=(i,j)=>({externalId:'a-'+i+'-'+j,title:titles[j%titles.length],company:companies[i%companies.length],
 location:cities[(i*3+j)%cities.length],employmentType:['社会招聘','校园招聘','实习'][j%3],salary:j%4?'8–12K/月':'',
 education:j%4?'本科':'大专',experience:j%3?'经验不限':'1–3年',
 description:'整理业务需求并跟进项目进度。\n维护数据报表和验收清单。',requirements:(j%2?'熟悉 Figma，能画出简单原型。':'熟悉 SQL，能按口径核对数据。')+'\n能清楚表达分析结论。',
 sourceUrl:roadmapUrl('job/'+i+'/'+j),publishedAt:isoDays(-(j%18)),recruitmentStatus:scenario[(i+j)%scenario.length],
 detailState:j%13===10?'detail_incomplete':'detail_complete'});
const notices=[{id:'notice-demo-1',title:'秋季公开招聘说明会',sourceUrl:roadmapUrl('notice/1'),publishedAt:isoDays(-1),extractedRoles:0},
 {id:'notice-demo-2',title:'实习项目开放报名',sourceUrl:roadmapUrl('notice/2'),publishedAt:isoDays(0),extractedRoles:0}];

function roadmapDirections(input){
  const evidence=input.evidence?.slice(0,2).map(row=>row.id)??[], skills=input.skills?.slice(0,1).map(row=>row.id)??[];
  const entries=input.requested_direction?[[input.requested_direction,'观察实际职责和入口要求，整理验证清单。']]:[
    ['AI 产品助理','将用户反馈变成可验收的产品需求。'],
    ['数据运营','用报表追踪活动和转化，找出异常。'],
    ['实施顾问','协助业务团队上线工具并完成交接。'],
    ['用户研究助理','整理访谈记录，验证常见使用问题。']];
  return {directions:entries.map(([name,overview])=>({name,overview,typical_work:['访谈、整理反馈与跟进改进','把结果写成团队可复用的文档'],
    why_explore:[{basis:evidence.length||skills.length?'evidence':'interest',text:'可以从已有记录中挑选一项相关经历，做一份演示作品。',evidence_ids:evidence,skill_ids:skills}],
    supporting_evidence_ids:evidence,skill_ids:skills,unknown_or_to_validate:['实际业务范围与入职培训'],explicit_gaps:[],next_steps:['对比三份岗位说明','准备一页实践案例']}))};
}
const mailSamples=()=>[
 ['青岚数字实验室 · AI 产品助理面试邀请','招聘组','面试时间：'+isoDays(2).slice(0,10)+' 14:00。请准备一页需求案例。'],
 ['纸舟软件 · 笔试通知','招聘组','请完成产品场景分析题，提交时间以邮件附件为准。'],
 ['潮汐数据 · 投递成功通知','招聘助理','我们已收到你的简历，进入下一轮后会邮件通知。'],
 ['星栈研究所 · 录用通知','招聘组','请于三个工作日内回复是否接受录用，并确认到岗时间。'],
 ['账户月度通知','订阅通知','本月的产品动态已更新。']
];
const roadmapMailReader=async function*(account,_credential,{testOnly,cursor,uidValidity,signal}){
  signal?.throwIfAborted();
  if(testOnly){yield {connected:true};return;}
  for(const [index,[subject,sender,body]] of mailSamples().entries()){
    signal?.throwIfAborted();
    if(uidValidity==='roadmap-v1'&&index+1<=cursor)continue;
    yield {uid:index+1,uidValidity:'roadmap-v1',messageId:'acceptance-'+index+'@'+DEMO_HOST,subject,sender:sender+' <hr@'+DEMO_HOST+'>',body,receivedAt:isoDays(-index/2)};
  }
  yield {checkpoint:true,uidValidity:'roadmap-v1',hasMore:false};
};

function sampleProfile(){
  let p=savePersonalInformation(emptyProfile(),{name:'林晓舟',email:'lin@example.invalid',phone:'13000000000',location:'杭州',targetRole:'AI 产品助理'});
  const entries=[
   ['江汀学院','education',{institution:'江汀学院',major:'信息管理',degree:'本科',location:'杭州',start:'2022-09',end:'2026-06'},'完成数据分析、产品设计和信息系统课程。'],
   ['松间互动产品实习','internship',{institution:'松间互动',role:'产品实习生',location:'杭州',start:'2025-07',end:'2025-10'},'用 Figma 绘制登记流程原型，整理 12 条用户反馈。'],
   ['活动报名数据看板','project',{role:'项目负责人',start:'2025-10',end:'2026-02'},'用 SQL 核对报名和签到数据，修正 17 条重复记录。'],
   ['校园科技社团','campus',{role:'活动组成员'},'协助筹备 3 场技术分享，整理参与者反馈。'],
   ['城市公益日','organization',{role:'志愿者'},'负责签到动线和物资交接。'],
   ['数据应用挑战赛','competition',{role:'小组成员'},'用 Excel 完成问卷汇总和图表制作。'],
   ['社区活动信息维护','work',{role:'信息助理'},'整理活动表，核对重复项目并更新排期。']
  ];
  for(const [title,kind,details,text] of entries){
    p=addExperience(p,{title,kind,details});
    p=addUserFact(p,{experienceId:p.experiences.at(-1).id,text,resumeReviewState:'eligible'});
  }
  for(const name of ['SQL','Figma','Excel','Axure','需求分析','用户访谈'])p=addSkill(p,{name});
  return addCertificate(p,{name:'数据应用挑战赛 · 优秀奖',issuer:'江汀学院',date:'2025-05',description:'完成问卷分析并汇报结果。'});
}

export {boards as roadmapSources,roadmapMailReader};

// The practice server has no model transport. Feed two known assertions
// through the same decision, evidence and follow-up code as a completed run.
async function exampleAnalysis(profile,workspace){
  const quotes=['熟悉 SQL，能按口径核对数据。','能清楚表达分析结论。'];
  const result=await analyzeProfileJob(profile,workspace.confirmed_job_text,{
    analyzeJD:async()=>({ok:true,value:{requirements:quotes.map((quote,i)=>({
      requirement_id:'R'+i,requirement:quote,jd_source_quote:quote,
      classification:'core',importance:i?'high':'medium',gate_type:'not_applicable'
    }))}}),
    analyzeCandidate:async({evidenceSources})=>{
      const fact=evidenceSources.find(s=>s.raw_text.includes('用 SQL 核对报名'));
      return {ok:true,value:{
        assessments:[
          {requirement_id:'R0',status:'strong_support',reason:fact.raw_text,candidate_evidence:[
            {source_id:fact.id,source:fact.source,source_quote:fact.raw_text,relation_to_requirement:'supports'}
          ]},
          {requirement_id:'R1',status:'uncertain',reason:'尚未说明如何向团队汇报核对结果。',candidate_evidence:[]}
        ],
        follow_up_candidates:[{requirement_ids:['R1'],question:'你怎样向团队说明重复报名的原因和处理结果？',rank:1}],
        explanation_candidates:[],resume_presentation_suggestion_candidates:[]
      }};
    }
  });
  if(!result.ok)throw Error('roadmap_example_analysis');
  return {session:result.session,sources:result.sources};
}

export async function seedRoadmapPractice({store,key,modelVault,mailVault}){
  const state=await store.snapshot(key);
  if(state.profile.revision||state.jobs?.length)throw Error('roadmap_seed_not_empty');
  const models=createAIModels({store,vault:modelVault,fetchImpl:roadmapOffline,enabled:true});
  await models.edit(key,{action:'save',revision:(await models.view(key)).revision,name:'DeepSeek Flash',provider:'deepseek',modelId:'deepseek-flash',baseUrl:'https://api.deepseek.com',protocol:'responses',apiKey:'local-roadmap-placeholder'});
  await store.editAISettings(key,s=>{for(const m of s.models)m.connection={status:'verified',capabilities:['chat','structured','tools'],testedAt:isoDays()};return s;});
  const profile=sampleProfile();
  profile.revision=1;await store.save(key,profile,0);
  const explore=explorationInput(profile,{context:'验证产品、数据与实施方向'});
  const latest=explorationFromOutput(profile,roadmapDirections(explore),explore);
  await store.commitExploration(key,latest,explorationSnapshot(profile));
  await store.editRoles(key,'save',{direction_id:latest.directions[0].id});
  await store.editRoles(key,'notes',{direction_id:latest.directions[0].id,notes:'本周挑三个岗位核对必备技能。'});
  const now=isoDays(),jobs=boards.flatMap((source,i)=>Array.from({length:12},(_,j)=>normalizeJobOpportunity({...posting(i,j),sourceName:source.name},{sourceId:source.id,sourceType:'api',now:isoDays(-(j%5))})));
  await store.saveJobOpportunities(key,jobs);
  for(const j of [jobs[0],jobs[1],jobs[12],jobs[25],jobs[38]])await store.editJobOpportunityContext(key,j.id,{inMyJobs:true,favorite:j!==jobs[38]});
  await store.editJobOpportunityContext(key,jobs[3].id,{favorite:true});
  for(const j of [jobs[0],jobs[12],jobs[25],jobs[38]])await store.editCareer(key,{operation:'prepare',jobKey:'o:'+j.id,confirmed:true});
  let current=await store.snapshot(key);
  for(const [index,app] of current.applications.entries()){
    const w=current.workspaces.find(w=>w.id===app.job_workspace_id);
    if(index===0)continue;
    const update=async (application,operation,data)=>store.editApplication(key,{job_workspace_id:w.id,application_id:application.id,expected_workspace_updated_at:w.updated_at,expected_revision:application.revision,operation,data});
    let a=await update(app,'status',{status:index===1?'applied':index===2?'interview':'closed',...(index===1?{applied_at:isoDays(-2),channel:'官网',resume_choice:'unrecorded'}:{}),...(index===3?{closed_reason:'other'}:{})});
    if(index===2){
      a=(await store.readApplications(key)).find(x=>x.id===app.id);
      await update(a,'add_event',{type:'interview',title:'一面 · 线上',due_at:isoDays(3),note:'准备三分钟项目介绍。'});
    }
  }
  const workspace=current.workspaces.find(w=>w.origin_opportunity_id===jobs[12].id);
  const analysis=await exampleAnalysis(profile,workspace);
  await store.saveWorkspaceResource(key,workspace.id,'job',analysis,profile.revision);
  const fact=profile.evidence.find(row=>row.text.includes('用 SQL 核对报名'));
  const examples=[jobs[0],jobs[12]];
  const {defaultId}=await store.readAISettings(key);
  await store.editGlobalMatches(key,()=>[{
    id:randomUUID(),name:'产品助理 · SQL 核对',status:'completed',createdAt:now,updatedAt:now,
    criteria:{},model:{id:defaultId,name:'DeepSeek Flash'},profileHash:'practice',
    candidates:examples.map(({id,title,company})=>({id,title,company})),ranking:examples.map(j=>j.id),
    rows:examples.map(j=>({jobId:j.id,fitLevel:'high',reason:'有 SQL 数据核对经历。',
      evidence:[{id:fact.id,quote:fact.text}],gaps:[],unknowns:['汇报分析结论的经历']}))
  }]);
  const sourceRows=boards.slice(0,3).map((s,i)=>({source:{id:s.id,name:s.name,type:s.category,sourceUrl:s.sourceUrl},status:'completed',requests:1,found:12,matched:12,imported:[],updated:[],unchanged:[],conflicts:[],protected:[],finishedAt:now,announcements:i===0?notices:[]}));
  const prefs=await store.saveDiscoveryPreferences(key,{directions:[],cities:[],recruitmentType:'',enabled:true});
  for(const row of sourceRows)await store.saveDiscoverySourceResult(key,row,prefs.revision);
  await store.saveDiscoveryResult(key,{runId:randomUUID(),trigger:'manual',status:'completed',startedAt:isoDays(-1),finishedAt:now,requests:3,found:36,matched:36,imported:[],updated:[],unchanged:[],conflicts:[],protected:[],sources:sourceRows},prefs.revision);
  for(const [index,name] of ['产品方向 · 通用简历','数据运营 · 投递版本','空白简历 · 可自由编辑'].entries()){
    const {item}=await store.editIndependentResume(key,{operation:'create',name});
    if(index===2)continue;
    const experiences=profile.experiences.slice(0,index===0?4:3).map(experience=>({experienceId:experience.id,title:experience.title,kind:experience.kind,resumeDetails:experience.resumeDetails,bullets:profile.evidence.filter(e=>e.experienceId===experience.id).map(e=>({id:e.id,text:e.text,evidenceIds:[e.id],edited:false}))}));
    const {item:saved}=await store.editIndependentResume(key,{operation:'save',id:item.id,expectedRevision:item.revision,expectedDraftRevision:0,confirmed:true,document:{...item.document,basics:{name:'林晓舟',email:'lin@example.invalid',location:'杭州'},targetRole:index===0?'AI 产品助理':'数据运营',experiences}});
    if(index===0){
      const {item:copy}=await store.editIndependentResume(key,{operation:'create',name:'纸舟软件 · 产品助理简历',
        jobKey:'o:'+workspace.origin_opportunity_id,jobStart:'copy',sourceResumeId:saved.id,expectedSourceRevision:saved.revision});
      await store.editIndependentResume(key,{operation:'save',id:copy.id,expectedRevision:copy.revision,
        expectedDraftRevision:0,confirmed:true,document:copy.document});
    }
  }

  const service=createWorkbenchService({store,vault:mailVault,imapReader:roadmapMailReader,discovery:{refresh:async()=>{throw Error('roadmap_offline');}}});
  try{
    const {accountId}=await service.saveAccount(key,{provider:'qq',email:'demo@example.invalid',authorizationCode:'demo-mail-not-a-real-credential'});
    await service.syncMail(key,accountId);
    let snap=await store.snapshot(key);
    const save=async (action,args)=>{const p=prepareWorkAction(await store.snapshot(key),action,args);return service.action(key,p.input);};
    const work=await save('save_automation',{title:'每日检查投递进度',type:'check_followups',time:'21:00',timeZone:'Asia/Shanghai',enabled:false});
    await service.runTask(key,work.automationId);
    const mail=snap.assistantData.messages.find(m=>m.type==='interview')??snap.assistantData.messages[0];
    await save('mail_todo',{mailId:mail.id,title:'面试 · 项目案例准备',type:'interview',dueAt:isoDays(2),note:'整理项目流程和验收结果。'});
  }finally{service.close();}
  let proposing=false;
  const agent=createJobAgent({store,model:async()=>proposing?{calls:[{
    id:randomUUID(),name:'create_reminder',arguments:JSON.stringify({title:'准备面试案例',dueAt:isoDays(1).slice(0,10),type:'todo'})
  }]}:({text:'准备面试时，可以用活动报名项目讲清楚三个问题：用户遇到了什么、你怎样验证、上线后用哪个指标衡量。'})});
  const docs=createAssistantDocuments({store,request:async()=>({text:JSON.stringify({title:'产品助理面试问答',sections:[{type:'qa',heading:'如何核对需求？',answer:'与使用者核对三个业务场景，再补上验收指标。'},{type:'qa',heading:'如何展示项目结果？',answer:'分别记录问题、采取的行动和可以复核的结果。'}]})})});
  for(const [page,text,id] of [['/assistant','帮我梳理本周求职安排'],['/assistant','AI 产品助理面试练习'],['/opportunities','列出最近发布的岗位'],['/my-jobs','这个岗位有什么要求？',jobs[0].id]]){
    const context={page,timeZone:'Asia/Shanghai',...(id?{jobOpportunityId:id}:{})};
    const {sessionId}=await agent.create(key,{context});
    await agent.send(key,{context,sessionId,text});await agent.wait(key);
    if(text.includes('面试练习'))await docs.generate(key,{sessionId,context,kind:'qa',instruction:'生成面试问答',requestId:randomUUID(),confirmed:true});
    if(text.includes('面试练习')){
      proposing=true;
      await agent.send(key,{context,sessionId,text:'帮我加一条明天准备面试案例的待办。'});await agent.wait(key);
      proposing=false;
    }
    if(text.includes('本周'))await agent.manage(key,{sessionId,action:'pin',context});
  }
  const session={...analysis.session,resumeText:fact.text};
  return {single:{item:{title:workspace.title,company:workspace.company,jdText:workspace.confirmed_job_text},
    session,workspace:buildWorkspaceModel(session)}};
}
