// @ts-check
// Presentation only: preserve stored text; never infer source locations.
/** @param {{origin?:string,replacesId?:string|null,sourceQuote?:string|null,experienceId?:string|null}} item
 * @param {ReadonlyArray<{id:string,title?:string|null}>} experiences */
export function evidenceSourcePresentation(item, experiences) {
  return {
    sourceType: item.origin === 'user_provided' ? item.replacesId ? '用户更正' : '用户补充' : '来自简历',
    rawText: item.sourceQuote || null,
    experienceTitle: experiences.find(experience => experience.id === item.experienceId)?.title || null,
  };
}
