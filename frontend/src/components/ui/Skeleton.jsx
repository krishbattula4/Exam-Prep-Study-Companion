export function DocSkeleton() {
  return <div style={{padding:"0 0.9rem"}}>
    {[1,2,3].map(i => <div key={i} className="skeleton skel-doc" />)}
  </div>;
}
export function ChatSkeleton() {
  return <div style={{padding:"1.25rem 1.4rem", display:"flex", flexDirection:"column", gap:14}}>
    {[1,2,3].map(i => <div key={i} style={{display:"flex",gap:9}}>
      <div className="skeleton" style={{width:28,height:28,borderRadius:"50%",flexShrink:0}}/>
      <div style={{flex:1}}><div className="skeleton skel-text"/><div className="skeleton skel-short"/></div>
    </div>)}
  </div>;
}
