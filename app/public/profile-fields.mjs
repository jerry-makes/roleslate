// @ts-check
/**
 * @typedef {Partial<Record<typeof personalInformationKeys[number],string>>} PersonalValues
 * @typedef {{title:string,fields:[keyof PersonalValues, string][]}} FieldGroup
 * @typedef {{id:string,kind:string,title:string,resumeDetails?:{degree?:string,institution?:string,major?:string}}} EducationEntry
 * @typedef {{experienceId:string,state:string,text:string,origin?:string,educationStudyMode?:string|null}} EducationEvidence
 * @typedef {{experiences:EducationEntry[],evidence:EducationEvidence[]}} EducationProfile
 */
// Presentation/input helpers only. They never decide an Assessment or Eligibility.
export const PROFILE_ARCHIVE_BYTES = 15_000_000;
export const ACTIVE_SOURCE_LIMIT = 100;
export const ACTIVE_SOURCE_FULL = `当前已有 ${ACTIVE_SOURCE_LIMIT} 份原文，请先归档一份。`;
/** @param {object} profile */
export function profileArchiveText(profile) {
  const text = JSON.stringify(profile, null, 2);
  if (new TextEncoder().encode(text).length <= PROFILE_ARCHIVE_BYTES) return text;
  const compact = JSON.stringify(profile);
  if (new TextEncoder().encode(compact).length > PROFILE_ARCHIVE_BYTES) throw Error('档案文件过大。');
  return compact;
}
/** @param {string} kind */
export function experienceFields(kind) {
  const dates = [["start", "开始时间"], ["end", "结束时间"]];
  if (kind === "education") return [["institution", "学校"], ["major", "专业"], ["degree", "学历"], ...dates, ["courses", "相关课程（可选填）"]];
  if (kind === "project") return [["role", "项目角色（可选填）"], ...dates];
  if (kind === "work" || kind === "internship") return [["institution", "公司"], ["role", kind === "work" ? "职位" : "实习岗位"], ...dates, ["location", "地点（可选填）"]];
  if (kind === "organization") return [["institution", "组织名称"], ["role", "角色 / 职务"], ...dates];
  if (kind === "campus") return [["institution", "学校 / 校园组织"], ["role", "角色"], ...dates];
  return [["institution", "所属组织（可选填）"], ["role", "角色（可选填）"], ["start", "开始时间（可选填）"], ["end", "结束时间（可选填）"]];
}
export const TARGET_ROLE_LIMIT = 500;
export const TARGET_ROLE_ERROR = `意向职位不能超过 ${TARGET_ROLE_LIMIT} 个字符`;
export const EXPECTED_CITY_LIMIT = 500;
export const EXPECTED_CITY_ERROR = `意向城市不能超过 ${EXPECTED_CITY_LIMIT} 个字符`;
export const PROFILE_URL_LIMIT=2048;
export const profileUrlFields={website:'个人网站',linkedin:'LinkedIn'};
/** @param {keyof typeof profileUrlFields} key @param {string | null | undefined} value */
export const profileUrlError=(key,value)=>{
  if(!value)return null;
  const label=profileUrlFields[key];
  if(value.length>PROFILE_URL_LIMIT)return label+'不能超过 '+PROFILE_URL_LIMIT+' 个字符';
  try{if(['https:','http:'].includes(new URL(value).protocol))return null;}catch{}
  return label+'请填写完整的 http 或 https 地址';
};
/** @param {PersonalValues} data */
export function personalInformationError(data) {
  if (/** @type {number} */ (data.expectedCity?.length) > EXPECTED_CITY_LIMIT) return EXPECTED_CITY_ERROR;
  if (/** @type {number} */ (data.targetRole?.length) > TARGET_ROLE_LIMIT) return TARGET_ROLE_ERROR;
  if (data.birthDate && (!/^\d{4}-\d{2}-\d{2}$/.test(data.birthDate) ||
      !Number.isFinite(Date.parse(data.birthDate)) || new Date(data.birthDate).toISOString().slice(0,10) !== data.birthDate))
    return "请选择有效的生日";
  for(const key of /** @type {(keyof typeof profileUrlFields)[]} */ (Object.keys(profileUrlFields))){
    const error=profileUrlError(key,data[key]);if(error)return error;
  }
  for (const [key, title] of /** @type {const} */ ([['height','身高'],['weight','体重']])) {
    if(data[key]?.trim()&&/^\d+\.\d{3,}$/.test(data[key]))return `${title}最多保留两位小数`;
    if (data[key]?.trim() && (!/^\d+(?:\.\d{1,2})?$/.test(data[key]) || Number(data[key]) <= 0)) return `${title}请填写大于零的数值`;
  }
  if (data.birthMonth && !/^\d{4}-(0[1-9]|1[0-2])$/.test(data.birthMonth))
    return "请选择有效的出生年月";
  if (data.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim()))
    return "请输入有效的邮箱地址";
  if (data.phone?.trim() && (!/^\+?[\d ()-]{6,30}$/.test(data.phone.trim()) ||
      data.phone.replace(/\D/g, "").length < 6))
    return "请输入有效的手机或联系电话";
  return null;
}

// Supplemental archive fields enter a resume only through explicit user-confirmed reference.
// Automatic/legacy generation continues to use the core scope below.
export const personalInformationKeys = /** @type {const} */ (['name','phone','email','targetRole','location','gender','birthYear','birthMonth','photo',
  'expectedCity','website','wechat','linkedin','birthDate','height','weight','ethnicity','hometown','politicalStatus','maritalStatus']);
/** @type {FieldGroup['fields']} */
export const personalSupplementFields = [['expectedCity','意向城市'],['website','个人网站'],['wechat','微信'],['linkedin','LinkedIn'],
  ['birthDate','生日'],['height','身高 cm'],['weight','体重 kg'],['ethnicity','民族'],['hometown','籍贯'],['politicalStatus','政治面貌'],['maritalStatus','婚姻情况']];
// Shared presentation groups; storage and resume field boundaries stay separate.
/** @param {PersonalValues} [data] @returns {FieldGroup[]} */
export function personalInformationGroups(data = {}, {editing=false} = {}) {
  return [
    {title:'基本信息',fields:[['name','姓名'],['phone','电话'],['email','邮箱'],['location','现居城市']]},
    {title:'求职意向',fields:[['expectedCity','意向城市'],['targetRole','意向职位']]},
    {title:'社交信息',fields:personalSupplementFields.filter(([key])=>['website','wechat','linkedin'].includes(key))},
    {title:'其他信息',fields:[['gender','性别'],...personalSupplementFields.filter(([key])=>!['expectedCity','website','wechat','linkedin'].includes(key)),...(editing||data.birthMonth?/** @type {FieldGroup['fields']} */ ([['birthMonth','出生年月']]):[]),...(data.birthYear&&!data.birthMonth?/** @type {FieldGroup['fields']} */ ([['birthYear','已有出生年']]):[])]}
  ];
}
/** @param {string | null | undefined} value */
export function personalLocationLabel(value){
  if(typeof value!=='string')return value;
  const repeat=value.trim().match(/^(北京|上海|天津|重庆)市?(?:\s*·\s*|\s+)\1市?$/);
  return repeat?repeat[1]:value;
}

/** @param {PersonalValues} [data] */
export function resumePersonalInformation(data = {}, {includeSupplemental=false} = {}) {
  return Object.fromEntries(/** @type {readonly (keyof PersonalValues)[]} */ (includeSupplemental?personalInformationKeys:['name','phone','email','targetRole','location','gender','birthYear','birthMonth','photo'])
    .filter(k => data[k] !== undefined).map(k => [k,data[k]]));
}

// Select-only local presentation catalogue; existing saved strings remain unchanged.
export const provinceCities = {
  浙江: ["杭州","宁波","温州","嘉兴","湖州","绍兴","金华","衢州","舟山","台州","丽水"],
  江苏: ["南京","无锡","徐州","常州","苏州","南通","连云港","淮安","盐城","扬州","镇江","泰州","宿迁"],
  广东: ["广州","韶关","深圳","珠海","汕头","佛山","江门","湛江","茂名","肇庆","惠州","梅州","汕尾","河源","阳江","清远","东莞","中山","潮州","揭阳","云浮"],
  福建: ["福州","厦门","莆田","三明","泉州","漳州","南平","龙岩","宁德"],
  四川: ["成都","自贡","攀枝花","泸州","德阳","绵阳","广元","遂宁","内江","乐山","南充","眉山","宜宾","广安","达州","雅安","巴中","资阳","阿坝","甘孜","凉山"],
  湖北: ["武汉","黄石","十堰","宜昌","襄阳","鄂州","荆门","孝感","荆州","黄冈","咸宁","随州","恩施","仙桃","潜江","天门","神农架"],
  湖南: ["长沙","株洲","湘潭","衡阳","邵阳","岳阳","常德","张家界","益阳","郴州","永州","怀化","娄底","湘西"],
  山东: ["济南","青岛","淄博","枣庄","东营","烟台","潍坊","济宁","泰安","威海","日照","临沂","德州","聊城","滨州","菏泽"],
  安徽: ["合肥","芜湖","蚌埠","淮南","马鞍山","淮北","铜陵","安庆","黄山","滁州","阜阳","宿州","六安","亳州","池州","宣城"],
  河南: ["郑州","开封","洛阳","平顶山","安阳","鹤壁","新乡","焦作","濮阳","许昌","漯河","三门峡","南阳","商丘","信阳","周口","驻马店","济源"],
  河北: ["石家庄","唐山","秦皇岛","邯郸","邢台","保定","张家口","承德","沧州","廊坊","衡水"],
  山西: ["太原","大同","阳泉","长治","晋城","朔州","晋中","运城","忻州","临汾","吕梁"],
  辽宁: ["沈阳","大连","鞍山","抚顺","本溪","丹东","锦州","营口","阜新","辽阳","盘锦","铁岭","朝阳","葫芦岛"],
  吉林: ["长春","吉林","四平","辽源","通化","白山","松原","白城","延边"],
  黑龙江: ["哈尔滨","齐齐哈尔","鸡西","鹤岗","双鸭山","大庆","伊春","佳木斯","七台河","牡丹江","黑河","绥化","大兴安岭"],
  江西: ["南昌","景德镇","萍乡","九江","新余","鹰潭","赣州","吉安","宜春","抚州","上饶"],
  陕西: ["西安","铜川","宝鸡","咸阳","渭南","延安","汉中","榆林","安康","商洛"],
  甘肃: ["兰州","嘉峪关","金昌","白银","天水","武威","张掖","平凉","酒泉","庆阳","定西","陇南","临夏","甘南"],
  青海: ["西宁","海东","海北","黄南","海南","果洛","玉树","海西"],
  云南: ["昆明","曲靖","玉溪","保山","昭通","丽江","普洱","临沧","楚雄","红河","文山","西双版纳","大理","德宏","怒江","迪庆"],
  贵州: ["贵阳","六盘水","遵义","安顺","毕节","铜仁","黔西南","黔东南","黔南"],
  海南: ["海口","三亚","三沙","儋州","五指山","琼海","文昌","万宁","东方","定安","屯昌","澄迈","临高","白沙","昌江","乐东","陵水","保亭","琼中"],
  内蒙古: ["呼和浩特","包头","乌海","赤峰","通辽","鄂尔多斯","呼伦贝尔","巴彦淖尔","乌兰察布","兴安","锡林郭勒","阿拉善"],
  广西: ["南宁","柳州","桂林","梧州","北海","防城港","钦州","贵港","玉林","百色","贺州","河池","来宾","崇左"],
  宁夏: ["银川","石嘴山","吴忠","固原","中卫"],
  新疆: ["乌鲁木齐","克拉玛依","吐鲁番","哈密","昌吉","博尔塔拉","巴音郭楞","阿克苏","克孜勒苏","喀什","和田","伊犁","塔城","阿勒泰","石河子","阿拉尔","图木舒克","五家渠","北屯","铁门关","双河","可克达拉","昆玉","胡杨河","新星","白杨"],
  西藏: ["拉萨","日喀则","昌都","林芝","山南","那曲","阿里"],
  北京: ["北京"],
  天津: ["天津"],
  上海: ["上海"],
  重庆: ["重庆"],
  香港: ["香港"],
  澳门: ["澳门"],
  台湾: ["台北","新北","桃园","台中","台南","高雄","基隆","新竹","嘉义","新竹县","嘉义县","宜兰","花莲","台东","澎湖","金门","连江","苗栗","彰化","南投","云林","屏东"],
};

/** @param {EducationProfile} profile @param {string} experienceId */
export function educationContext(profile, experienceId) {
  const experience = profile.experiences.find((item) => item.id === experienceId && item.kind === "education");
  if (!experience) return null;
  const facts = profile.evidence.filter((item) => item.experienceId === experience.id && item.state === "active");
  const details = experience.resumeDetails ?? {};
  const degree = details.degree?.trim();
  // A literal education mention is used to narrow the UI question, not to infer Gate status.
  const bachelorQuote = facts.find((item) => !item.educationStudyMode && item.text.includes("本科")) ??
    facts.find(item=>item.educationStudyMode&&/^我确认：[\s\S]+，这段本科教育(?:为全日制|不是全日制)。$/.test(item.text));
  if (!degree?.includes("本科") && !bachelorQuote) return null;
  // Older archives may retain only the user's typed confirmation. Reuse its
  // original context without recursively quoting a generated confirmation.
  let known=bachelorQuote?.text;
  if(bachelorQuote?.educationStudyMode){let match;while((match=/^我确认：([\s\S]+)，这段本科教育(?:为全日制|不是全日制)。$/.exec(/** @type {string} */ (known))))known=match[1];}
  return { id: experience.id, known: degree ?
    [details.institution || experience.title, details.major, degree].filter(Boolean).join(" · ") :
    known,
    mode: facts.findLast((item) => item.origin === "user_provided" && item.educationStudyMode)?.educationStudyMode ?? null };
}

/** @param {EducationProfile} profile @param {{classification:string,gateType?:string,jdQuote:string}|null|undefined} requirement */
export function educationConfirmation(profile, requirement) {
  if (requirement?.classification !== "gate" || requirement.gateType === "minimum_duration" ||
      !/全日制.*本科/s.test(requirement.jdQuote)) return [];
  return profile.experiences.map((item) => educationContext(profile, item.id)).filter((item) => item && !item.mode);
}

/** @param {EducationProfile} profile @param {string} experienceId @param {string} choice */
export function studyModeText(profile, experienceId, choice) {
  const context = educationContext(profile, experienceId);
  if (!context || !["yes", "no"].includes(choice)) throw new Error("请选择有效的教育经历和学习形式");
  return `我确认：${context.known}，这段本科教育${choice === "yes" ? "为全日制" : "不是全日制"}。`;
}
