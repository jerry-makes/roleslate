// The same public catalog row is used by the local service and both model pickers.
// An absent text flag keeps the classifier fallback; false is an explicit exclusion.
export interface CatalogModel {
  id:string;
  text?:boolean;
  contextTokens?:number;
  outputTokens?:number;
  imageInput?:true;
  methods?:string[];
}

export interface Catalog {
  models?:CatalogModel[];
  excludedIds?:string[];
  updatedAt?:number|null;
  error?:string|null;
  stale?:boolean;
  canRefresh?:boolean;
  hasMore?:boolean;
}

export interface ProviderFields {
  pipeline_tag?:unknown;
  task?:unknown;
  type?:unknown;
  supported_endpoints?:unknown;
  supportedGenerationMethods?:unknown;
  output_modalities?:unknown;
  outputModalities?:unknown;
  supportedOutputModalities?:unknown;
  architecture?:{output_modalities?:unknown}|null;
  capabilities?:unknown;
  context_length?:unknown;
  context_window?:unknown;
  inputTokenLimit?:unknown;
  max_output_tokens?:unknown;
  outputTokenLimit?:unknown;
  input_modalities?:unknown;
  supports_image_in?:unknown;
}

// One-off probe requests carry a connection reference, never its credentials.
export interface ProbeSelection {
  modelId:string;
  reasoningEffort:string;
  connectionId?:string;
  legacyModelId?:string;
  version?:number;
  revision:number;
}
