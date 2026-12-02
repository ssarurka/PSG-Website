// Read-only Microsoft Graph calendar endpoint for Vercel.
// Configure the four environment variables listed in .env.example.
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"s-maxage=60, stale-while-revalidate=300"}});
export default async function handler(request){
 if(request.method!=="GET")return reply({error:"Method not allowed"},405);
 const {MICROSOFT_TENANT_ID,MICROSOFT_CLIENT_ID,MICROSOFT_CLIENT_SECRET,PSG_CALENDAR_EMAIL}=process.env;
 if(!MICROSOFT_TENANT_ID||!MICROSOFT_CLIENT_ID||!MICROSOFT_CLIENT_SECRET||!PSG_CALENDAR_EMAIL)return reply({mode:"demo",events:[]});
 try{
  const u=new URL(request.url),s=u.searchParams.get("start"),e=u.searchParams.get("end"),start=s&&Number.isFinite(Date.parse(s))?new Date(s):new Date(),end=e&&Number.isFinite(Date.parse(e))?new Date(e):new Date(Date.now()+120*86400000);
  if(end<=start||end-start>370*86400000)return reply({error:"Invalid date range"},400);
  const tokenRes=await fetch(`https://login.microsoftonline.com/${encodeURIComponent(MICROSOFT_TENANT_ID)}/oauth2/v2.0/token`,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:MICROSOFT_CLIENT_ID,client_secret:MICROSOFT_CLIENT_SECRET,scope:"https://graph.microsoft.com/.default",grant_type:"client_credentials"})});
  const token=await tokenRes.json();if(!tokenRes.ok){console.error(token);return reply({error:"Microsoft authentication failed"},502)}
  const graph=new URL(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(PSG_CALENDAR_EMAIL)}/calendarView`);
  graph.searchParams.set("startDateTime",start.toISOString());graph.searchParams.set("endDateTime",end.toISOString());graph.searchParams.set("$select","id,subject,start,end,isAllDay,location,bodyPreview,webLink,categories,sensitivity");graph.searchParams.set("$orderby","start/dateTime");graph.searchParams.set("$top","100");
  let next=graph.toString(),events=[];
  while(next&&events.length<500){const r=await fetch(next,{headers:{Authorization:`Bearer ${token.access_token}`,Prefer:'outlook.timezone="UTC"'}});const data=await r.json();if(!r.ok){console.error(data);return reply({error:"Could not read PSG calendar. Check Graph permissions and mailbox access."},502)}
   for(const x of data.value||[]){if(x.sensitivity==="private")continue;events.push({id:x.id,subject:x.subject||"Untitled event",start:x.start.dateTime+"Z",end:x.end.dateTime+"Z",isAllDay:!!x.isAllDay,location:x.location?.displayName||"",description:x.bodyPreview||"",webLink:x.webLink||"",categories:x.categories||[]})}
   next=data["@odata.nextLink"]||null;
  }
  return reply({mode:"live",events});
 }catch(err){console.error(err);return reply({error:"Unexpected calendar service error"},500)}
}