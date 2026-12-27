import {randomUUID} from 'node:crypto';
import {analyzeProfileJob} from '../app/profile-analysis.mjs';
import {buildWorkspaceModel} from '../app/workspace.mjs';
import {roadmapOffline,isoDays,boards,posting,practiceResults,practiceRanking,practiceExperiences,roadmapDirections,roadmapMailReader,sampleProfile} from './roadmap-materials.mjs';
import {normalizeJobOpportunity} from '../app/job-opportunities.mjs';
import {createAIModels} from '../app/ai-models.mjs';
import {createWorkbenchService} from '../app/workbench-service.mjs';
import {createAssistantDocuments} from '../app/assistant-documents.mjs';
import {createJobAgent} from '../app/job-agent.mjs';
import {explorationFromOutput,explorationInput,explorationSnapshot} from '../app/role-exploration.mjs';
import {prepareWorkAction} from '../app/assistant-data.mjs';

export {boards as roadmapSources,roadmapMailReader,roadmapOffline};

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
  await store.editGlobalMatches(key,()=>[
    practiceRanking(randomUUID(),now,defaultId,examples,fact)
  ]);
  const sourceRows=practiceResults(now);
  const prefs=await store.saveDiscoveryPreferences(key,{directions:[],cities:[],recruitmentType:'',enabled:true});
  for(const row of sourceRows)await store.saveDiscoverySourceResult(key,row,prefs.revision);
  await store.saveDiscoveryResult(key,{runId:randomUUID(),trigger:'manual',status:'completed',startedAt:isoDays(-1),finishedAt:now,requests:3,found:36,matched:36,imported:[],updated:[],unchanged:[],conflicts:[],protected:[],sources:sourceRows},prefs.revision);
  for(const [index,name] of ['产品方向 · 通用简历','数据运营 · 投递版本','空白简历 · 可自由编辑'].entries()){
    const {item}=await store.editIndependentResume(key,{operation:'create',name});
    if(index===2)continue;
    const experiences=practiceExperiences(profile,index);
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
  const agent=createJobAgent({store,model:async()=>({text:'准备面试时，可以用活动报名项目讲清楚用户遇到了什么、你怎样验证、上线后用哪个指标衡量。'})});
  const docs=createAssistantDocuments({store,request:async()=>({text:JSON.stringify({title:'产品助理面试问答',sections:[{type:'qa',heading:'如何核对需求？',answer:'与使用者核对三个业务场景，再补上验收指标。'},{type:'qa',heading:'如何展示项目结果？',answer:'分别记录问题、采取的行动和可以复核的结果。'}]})})});
  for(const [page,text,id] of [['/assistant','帮我梳理本周求职安排'],['/assistant','AI 产品助理面试练习'],['/opportunities','列出最近发布的岗位'],['/my-jobs','这个岗位有什么要求？',jobs[0].id]]){
    const context={page,timeZone:'Asia/Shanghai',...(id?{jobOpportunityId:id}:{})};
    const {sessionId}=await agent.create(key,{context});
    await agent.send(key,{context,sessionId,text});await agent.wait(key);
    if(text.includes('面试练习'))await docs.generate(key,{sessionId,context,kind:'qa',instruction:'生成面试问答',requestId:randomUUID(),confirmed:true});
    if(text.includes('面试练习')){
      await agent.send(key,{context,sessionId,text:'帮我修改已有日程。'});await agent.wait(key);
    }
    if(text.includes('本周'))await agent.manage(key,{sessionId,action:'pin',context});
  }
  const session={...analysis.session,resumeText:fact.text};
  return {single:{item:{title:workspace.title,company:workspace.company,jdText:workspace.confirmed_job_text},
    session,workspace:buildWorkspaceModel(session)}};
}
