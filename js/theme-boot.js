/* Runs in <head> before the page draws, so there is no light/dark flash. (Moved out of index.html so the page's
   Content-Security-Policy can forbid inline scripts.) */
try{if(localStorage.getItem("homebase.light.v1")==="1")document.documentElement.classList.add("hb-light")}catch(e){}
/* set the theme before first paint (same rules as the Settings module). The theme is copied to
   localStorage as homebase.theme.v1; everything else is in IndexedDB. Older copies kept it in homebase.settings.v1. */
try{var s=JSON.parse(localStorage.getItem("homebase.theme.v1")||"null")||(JSON.parse(localStorage.getItem("homebase.settings.v1")||"{}").theme)||{},m=s.mode||"auto",t;
if(m==="light"||m==="dark")t=m;else if(m==="system")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";
else if(s.override&&new Date(s.override.until)>new Date())t=s.override.theme;
else{var n=new Date(),c=n.getHours()*60+n.getMinutes(),f=function(x){x=String(x).split(":");return x[0]*60+ +x[1]},L=f(s.lightAt||"07:00"),D=f(s.darkAt||"22:00");t=(L===D||(L<D?(c>=L&&c<D):(c>=L||c<D)))?"light":"dark";}
document.documentElement.dataset.theme=t;}catch(e){}
