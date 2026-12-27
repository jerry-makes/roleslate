export type Facts = [string,string][];

export function FactsList({values,className}: {values:Facts;className?:string}) {
  return <dl className={className ? 'ai-config-facts '+className : 'ai-config-facts'}>
    {values.map(([label,value],i) => <div key={i}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>;
}
