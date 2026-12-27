// @ts-check
import {addCertificate,addExperience,addSkill,addUserFact,emptyProfile,savePersonalInformation} from '../app/profile.mjs';

// Only produces the in-memory practice fixtures. No vault, account or desktop writes.
/** @typedef {{testOnly?:boolean, cursor:number, uidValidity?:string, signal?:AbortSignal}} ReadOptions */
const DEMO_HOST='workbench-roadmap.example.invalid';
/** @param {string} path */
const roadmapUrl=path=>'https://'+DEMO_HOST+'/'+path;
const roadmapOffline=async()=>{throw Error('roadmap_offline')};

const isoDays=(n=0)=>new Date(Date.now()+n*86400000).toISOString();
const titles=['AI 产品助理','数据运营专员','测试工程师','用户研究助理','产品运营实习生','实施顾问','内容策划','项目助理','数据分析实习生','业务分析师','客户成功专员','应用开发工程师'];
const companies=['青岚数字实验室','纸舟软件','松间互动','星栈研究所','潮汐数据','鹿灯创意','北窗系统','木云工作室'];
const cities=['浙江杭州','浙江温州','上海','北京','广东深圳','四川成都','湖北武汉','江苏南京','陕西西安','重庆','福建厦门','湖南长沙','山东青岛','辽宁大连','云南昆明','广西南宁','安徽合肥'];
const scenario=['active','active','unknown','closed','paused','expired'];
/** @param {number} i */
const sourceId=i=>'demo-board-'+i;
/** @param {number} i */
const boardUrl=i=>roadmapUrl('careers/board-'+i);
const boards=Array.from({length:14},(_,i)=>({id:sourceId(i),name:(companies[i%companies.length]??'演示机构')+' · '+['企业招聘','校园公告','人才平台'][i%3]+(i>=8?' · 分站':''),sourceUrl:boardUrl(i),sourceType:'api',adapterId:'roadmap',catalogManaged:true,category:['企业官网','校招公告','招聘平台'][i%3],limits:{runMs:20000,intervalMs:0}}));
/** @param {number} i @param {number} j */
const posting=(i,j)=>({externalId:'a-'+i+'-'+j,title:titles[j%titles.length],company:companies[i%companies.length],
 location:cities[(i*3+j)%cities.length],employmentType:['社会招聘','校园招聘','实习'][j%3],salary:j%4?'8–12K/月':'',
 education:j%4?'本科':'大专',experience:j%3?'经验不限':'1–3年',
 description:'整理业务需求并跟进项目进度。\n维护数据报表和验收清单。',requirements:(j%2?'熟悉 Figma，能画出简单原型。':'熟悉 SQL，能按口径核对数据。')+'\n能清楚表达分析结论。',
 sourceUrl:roadmapUrl('job/'+i+'/'+j),publishedAt:isoDays(-(j%18)),recruitmentStatus:scenario[(i+j)%scenario.length],
 detailState:j%13===10?'detail_incomplete':'detail_complete'});
const notices=[{id:'notice-demo-1',title:'秋季公开招聘说明会',sourceUrl:roadmapUrl('notice/1'),publishedAt:isoDays(-1),extractedRoles:0},
 {id:'notice-demo-2',title:'实习项目开放报名',sourceUrl:roadmapUrl('notice/2'),publishedAt:isoDays(0),extractedRoles:0}];

/** @param {{requested_direction?:string,evidence?:{id:string}[], skills?:{id:string}[]}} input */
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
/** @param {unknown} account @param {unknown} _credential @param {ReadOptions} options */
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
  /** @type {[string,string,Record<string,string>,string][]} */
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
    p=addUserFact(p,{experienceId:/** @type {import("../app/profile-contract").Experience} */ (p.experiences.at(-1)).id,text,resumeReviewState:'eligible'});
  }
  for(const name of ['SQL','Figma','Excel','Axure','需求分析','用户访谈'])p=addSkill(p,{name});
  return addCertificate(p,{name:'数据应用挑战赛 · 优秀奖',issuer:'江汀学院',date:'2025-05',description:'完成问卷分析并汇报结果。'});
}

/** @param {string} now */
export function practiceResults(now){
  return boards.slice(0,3).map((s,i)=>({
    source:{id:s.id,name:s.name,type:s.category,sourceUrl:s.sourceUrl},
    status:'completed',requests:1,found:12,matched:12,
    imported:[],updated:[],unchanged:[],conflicts:[],protected:[],
    finishedAt:now,announcements:i===0?notices:[]
  }));
}

/**
 * @param {string} id
 * @param {string} now
 * @param {string} defaultId
 * @param {{id:string,title:string,company:string}[]} examples
 * @param {{id:string,text:string}} fact
 */
export function practiceRanking(id,now,defaultId,examples,fact){
  return {
    id,name:'产品助理 · SQL 核对',status:'completed',createdAt:now,updatedAt:now,
    criteria:{},model:{id:defaultId,name:'DeepSeek Flash'},profileHash:'practice',
    candidates:examples.map(({id,title,company})=>({id,title,company})),
    ranking:examples.map(j=>j.id),
    rows:examples.map(j=>({
      jobId:j.id,fitLevel:'high',reason:'有 SQL 数据核对经历。',
      evidence:[{id:fact.id,quote:fact.text}],gaps:[],unknowns:['汇报分析结论的经历']
    }))
  };
}

/**
 * @typedef {{id:string,title:string,kind:string,resumeDetails:Record<string,string>}} Experience
 * @typedef {{id:string,experienceId:string,text:string}} Evidence
 * @param {{experiences:Experience[],evidence:Evidence[]}} profile
 * @param {number} index
 */
export function practiceExperiences(profile,index){
  return profile.experiences.slice(0,index===0?4:3).map(experience=>({
    experienceId:experience.id,title:experience.title,kind:experience.kind,
    resumeDetails:experience.resumeDetails,
    bullets:profile.evidence.filter(e=>e.experienceId===experience.id)
      .map(e=>({id:e.id,text:e.text,evidenceIds:[e.id],edited:false}))
  }));
}

export {roadmapOffline,isoDays,boards,posting,notices,roadmapDirections,roadmapMailReader,sampleProfile};
