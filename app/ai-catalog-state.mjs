// @ts-check
/**
 * @typedef {import('../ui/src/catalog-contract.ts').CatalogModel} Model
 * @typedef {{page:number,received:number,token:string,visited:string[]}} Cursor
 * @typedef {{models:Model[],cursor?:Cursor}} Progress
 * @typedef {Progress & {
 *   fingerprint:string, successAt:number|null, attemptAt:number|null,
 *   error:string|null, retryAt:number|null
 * }} CachedDirectory
 */
const methods=new Set(['generateContent','countTokens','embedContent','batchEmbedContents',
  'bidiGenerateContent','predict','predictLongRunning']);
const errors=new Set(['missing_key','authentication','permission','rate_limit','unavailable','network',
  'timeout','unsupported','redirect','invalid_response','limit','storage']);
const modelId=/^[a-z0-9][a-z0-9._:/-]{0,199}$/i;
const digest=/^[a-f0-9]{64}$/;

/** @param {unknown} id @returns {id is string} */
export const isModelId=id=>typeof id==='string'&&modelId.test(id)&&!id.includes('://')&&!/^(?:sk-|AIza)/.test(id);

/**
 * Provider metadata is still untrusted here, even when the ID was checked.
 * @param {{id?:unknown,methods?:unknown,contextTokens?:unknown,outputTokens?:unknown,
 *          text?:unknown,imageInput?:unknown}} model
 * @returns {Model|null}
 */
export function narrowModel(model) {
  if (!isModelId(model?.id)) return null;
  const capacity = /** @type {Partial<Pick<Model,'contextTokens'|'outputTokens'>>} */({});
  for (const key of /** @type {const} */(['contextTokens','outputTokens'])) {
    const size=model[key];
    if (typeof size==='number' && Number.isSafeInteger(size) && size>0) capacity[key]=size;
  }
  const names=model.methods;
  return {id:model.id,...capacity,...(typeof model.text==='boolean'?{text:model.text}:{}),
    ...(model.imageInput===true?{imageInput:true}:{}),
    ...(Array.isArray(names)?{methods:[...methods].filter(m=>names.includes(m))}:{})};
}

/** @param {unknown} value */
function stamp(value) {
  return typeof value==='number'&&Number.isSafeInteger(value)&&value>0&&value<8.64e15 ? value : null;
}

/** @param {unknown} input @returns {CachedDirectory|null} */
export function validateCatalogCache(input) {
  if (!input || typeof input!=='object') return null;
  const value=/** @type {Partial<CachedDirectory>} */(input);
  if (!digest.test(value.fingerprint??'')) return null;
  const successAt=stamp(value.successAt);
  const models=successAt&&Array.isArray(value.models) ? value.models.map(narrowModel).filter(model=>model!==null) : [];
  const p=value.cursor;
  const cursor=p&&Number.isSafeInteger(p.page)&&p.page>=0&&Number.isSafeInteger(p.received)&&p.received>=0&&
    typeof p.token==='string'&&p.token.length<=8192&&Array.isArray(p.visited)&&p.visited.every(v=>digest.test(v))?
    {page:p.page,received:p.received,token:p.token,visited:p.visited}:null;
  return {fingerprint:/** @type {string} */(value.fingerprint),models,...(cursor?{cursor}:{}),successAt,
    attemptAt:stamp(value.attemptAt),error:value.error&&errors.has(value.error)?value.error:null,retryAt:stamp(value.retryAt)};
}

/** @param {string|null} value @param {number} now */
export function retryAfter(value,now) {
  const time=/^\d+$/.test(value??'')?now+Number(value)*1000:Date.parse(value??'');
  return Number.isSafeInteger(time)&&time>now&&time<8.64e15?time:now+30_000;
}

/** @param {Progress|null|undefined} previous @param {Progress} candidate @param {string} code */
export function keepDirectoryProgress(previous,candidate,code) {
  if (!candidate.cursor || !['rate_limit','network','unavailable','timeout'].includes(code)) return false;
  // An interrupted fresh refresh must not displace a previously complete, usable catalog.
  return !!previous?.cursor || !previous?.models?.length;
}

/**
 * Use the same failure classification for draft previews and saved connections.
 * The two callers deliberately store different retry and timestamp fields.
 * @param {Progress|null|undefined} previous @param {Progress} next
 * @param {{message?:string}|null} failure @param {boolean} timedOut
 */
export function directoryFailure(previous,next,failure,timedOut) {
  const code=timedOut?'timeout':failure?.message&&errors.has(failure.message)?failure.message:'network';
  return {code,keep:keepDirectoryProgress(previous,next,code)};
}
