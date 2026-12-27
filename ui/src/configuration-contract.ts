// User-visible configuration sent by the local model service to the editor.
// References are opaque. Neither the editor nor this type has access to keys.
import type {Catalog} from './catalog-contract';
import type {Check} from './CapabilityReport';

export interface ServiceRecord {
  id:string;
  name:string;
  provider:string;
  protocol:string;
  baseUrl:string;
  version:number;
  secretRef:string;
  billingSite?:string;
  // Legacy standalone models can be opened in the same connection editor.
  keyUnavailable?:boolean;
  connection?:Partial<Check>;
}
export interface PublicAccount extends ServiceRecord {
  directory?:Catalog;
  canAddSearchModel?:boolean;
}
export interface PublicModel extends ServiceRecord {
  connectionId?:string;
  modelId:string;
  reasoningEffort?:string;
  strengthConfigured?:boolean;
  localSimulation?:boolean;
  workbenchUsable?:boolean;
  sourceSearchAvailable?:boolean;
}
export interface ConfigurationData {
  revision:number;
  defaultId:string|null;
  searchModelId?:string|null;
  connections?:PublicAccount[];
  models:PublicModel[];
}
export interface Configuration extends ConfigurationData {
  encryptionAvailable:boolean;
  legacyConfigured:boolean;
  localModelOnly?:boolean;
  features:Record<string,string>;
}
