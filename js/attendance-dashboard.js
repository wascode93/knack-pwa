/* CRC Attendance Dashboard — isolated PWA page module */
(function () {
  "use strict";
  const OBJECT_KEY = "object_13";
  const FIELD = { date:"field_234", attendance:"field_462", member:"field_96", homecell:"field_92", church:"field_994", zonePastor:"field_1027", zoneOverseer:"field_970", zoneSupervisor:"field_1028", homecellLeader:"field_1029" };
  const $ = id => document.getElementById(id);
  let records = [];
  let trendChart = null;\n  let membershipChart = null;\n  let activeTrendMetric = "members";
  let churchChart = null;
  let homecellChart = null;

  function plain(value) {
    if (value === null || value === undefined) return "";
    if (Array.isArray(value)) return value.map(plain).filter(Boolean).join(", ");
    if (typeof value === "object") {
      if (value.identifier) return String(value.identifier);
      if (value.name) return plain(value.name);
      if (value.fullName) return String(value.fullName);
      if (value.first || value.last) return [value.first,value.last].filter(Boolean).join(" ");
      return "";
    }
    return String(value).replace(/<[^>]*>/g,"").trim();
  }
  function rawField(record,key) {
    return record[key+"_raw"] !== undefined ? record[key+"_raw"] : record[key];
  }
  function connection(record,key) {
    const raw=rawField(record,key);
    let id="",name="";
    if(Array.isArray(raw) && raw.length){
      const first=raw[0];
      id=first.id || first.identifier || first.record_id || "";
      name=first.identifier || first.name || "";
      if(first.name && typeof first.name==="object") name=plain(first.name);
    } else if(raw && typeof raw==="object") {
      id=raw.id || raw.identifier || "";
      name=raw.identifier || raw.name || "";
    }
    const formatted=plain(record[key]);
    return {id:String(id||""),name:String(name||formatted||"").trim()};
  }
  function dateValue(value) {
    if(!value) return null;
    // Knack date raw values are objects; use date_formatted (DD/MM/YYYY)
    // before falling back to the raw date property.
    if (typeof value === "object" && !Array.isArray(value)) {
      value = value.date_formatted || value.date || value.value || "";
    }
    const s=plain(value);
    let m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if(m) return new Date(Number(m[3]),Number(m[2])-1,Number(m[1]));
    m=s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if(m) return new Date(Number(m[1]),Number(m[2])-1,Number(m[3]));
    const d=new Date(s);
    return Number.isNaN(d.getTime())?null:new Date(d.getFullYear(),d.getMonth(),d.getDate());
  }
  function iso(d){return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");}
  function toRecord(r) {
    const member=connection(r,FIELD.member);
    const homecell=connection(r,FIELD.homecell);
    const names={};
    ["church","zonePastor","zoneOverseer","zoneSupervisor","homecellLeader"].forEach(k=>{names[k]=connection(r,FIELD[k]).name || plain(rawField(r,FIELD[k]));});
    const date=dateValue(rawField(r,FIELD.date));
    const attendanceRaw=rawField(r,FIELD.attendance);
    const attendance=Array.isArray(attendanceRaw)?attendanceRaw.map(plain):plain(attendanceRaw).split(",");
    return {id:r.id,memberId:member.id,memberName:member.name || plain(r[FIELD.member]) || "Unknown member",date:date?iso(date):"",attendance:attendance.map(x=>String(x).trim()).filter(Boolean),homecellId:homecell.id,homecellName:homecell.name,...names};
  }
  async function fetchAttendance() {
    if (typeof HomecellData === "undefined") throw new Error("The shared Knack data module did not load.");
    await HomecellData.getAccessToken();
    const rows=await HomecellData.fetchAllRecords(OBJECT_KEY);
    return rows.map(toRecord).filter(r=>r.date);
  }

  const CACHE_DB = "crc_attendance_dashboard";
  const CACHE_VERSION = 1;
  const CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

  function openAttendanceCache() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("IndexedDB is not available in this browser."));
        return;
      }
      const request = indexedDB.open(CACHE_DB, CACHE_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("attendance")) {
          db.createObjectStore("attendance", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("metadata")) {
          db.createObjectStore("metadata", { keyPath: "key" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not open attendance cache."));
    });
  }

  async function readAttendanceCache() {
    const db = await openAttendanceCache();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(["attendance", "metadata"], "readonly");
      const recordsRequest = tx.objectStore("attendance").getAll();
      const metadataRequest = tx.objectStore("metadata").get("lastRefresh");
      tx.oncomplete = () => {
        db.close();
        resolve({
          records: recordsRequest.result || [],
          refreshedAt: metadataRequest.result ? metadataRequest.result.value : 0
        });
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error || new Error("Could not read attendance cache."));
      };
    });
  }

  async function writeAttendanceCache(list) {
    const db = await openAttendanceCache();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(["attendance", "metadata"], "readwrite");
      const attendanceStore = tx.objectStore("attendance");
      attendanceStore.clear();
      list.forEach(record => {
        if (record.id) attendanceStore.put(record);
      });
      tx.objectStore("metadata").put({ key: "lastRefresh", value: Date.now(), count: list.length });
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => {
        db.close();
        reject(tx.error || new Error("Could not save attendance cache."));
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error || new Error("Attendance cache update was cancelled."));
      };
    });
  }

  function cacheIsFresh(refreshedAt) {
    if (!refreshedAt) return false;
    // The cache is fresh for the current Sunday-to-Saturday week.
    // Comparing with the local start of this week also works across month/year boundaries.
    const now = new Date();
    const startOfThisWeek = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - now.getDay()
    ).getTime();
    return refreshedAt >= startOfThisWeek;
  }

  function showRecords(list) {
    records = list;
    populateFilters();
    resetFilters();
    $("attendance-content").hidden = false;
    $("attendance-status").hidden = true;
  }
  function dateRange(list) {
    const dates=list.map(r=>r.date).filter(Boolean).sort();
    return dates.length?{min:dates[0],max:dates[dates.length-1]}:null;
  }
  function optionsFor(id,key,label) {
    const select=$(id), previous=select.value;
    const values=[...new Set(records.map(r=>r[key]).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
    select.replaceChildren(new Option(label,""));
    values.forEach(v=>select.add(new Option(v,v)));
    if(values.includes(previous)) select.value=previous;
  }
  function populateFilters() {
    optionsFor("filter-church","church","All churches");
    optionsFor("filter-zone-pastor","zonePastor","All zone pastors");
    optionsFor("filter-zone-overseer","zoneOverseer","All zone overseers");
    optionsFor("filter-zone-supervisor","zoneSupervisor","All zone supervisors");
    optionsFor("filter-homecell-leader","homecellLeader","All Homecell leaders");
    optionsFor("filter-homecell","homecellName","All Homecells");
  }
  function getFiltered() {
    const start=$("attendance-start").value,end=$("attendance-end").value;
    const filters=[["filter-church","church"],["filter-zone-pastor","zonePastor"],["filter-zone-overseer","zoneOverseer"],["filter-zone-supervisor","zoneSupervisor"],["filter-homecell-leader","homecellLeader"],["filter-homecell","homecellName"]];
    return records.filter(r=>(!start||r.date>=start)&&(!end||r.date<=end)&&filters.every(([id,key])=>!$(id).value||r[key]===$(id).value));
  }
  function sundaysBetween(start,end) {
    const result=[]; const d=new Date(start+"T12:00:00"); const last=new Date(end+"T12:00:00");
    if(Number.isNaN(d.getTime())||Number.isNaN(last.getTime())||d>last)return result;
    d.setDate(d.getDate()+((7-d.getDay())%7));
    while(d<=last){result.push(iso(d));d.setDate(d.getDate()+7);}
    return result;
  }
  const BAND_LABELS=["Very consistent","Consistent","Moderate","Infrequent","Very infrequent","No attendance"];
  function metrics(list,start,end) {
    const sundays=sundaysBetween(start,end),sundaySet=new Set(sundays),members=new Map();
    list.forEach(r=>{
      if(!sundaySet.has(r.date))return;
      const id=r.memberId||r.memberName;if(!id)return;
      if(!members.has(id))members.set(id,{church:new Set(),homecell:new Set()});
      const m=members.get(id);
      if(r.attendance.some(x=>["Edinburgh AM","Edinburgh PM","Glasgow AM"].includes(x)))m.church.add(r.date);
      if(r.attendance.includes("Homecell"))m.homecell.add(r.date);
    });
    function category(key){
      const distribution=[0,0,0,0,0,0];let total=0,reach=0;
      members.forEach(m=>{const count=m[key].size,pct=sundays.length?count/sundays.length*100:0;total+=count;if(count)reach++;distribution[pct>=90?0:pct>=75?1:pct>=50?2:pct>=25?3:pct>0?4:5]++;});
      return {average:sundays.length?total/sundays.length:0,reach,distribution};
    }
    return {sundays:sundays.length,members:members.size,church:category("church"),homecell:category("homecell")};
  }
  function monthlyTrend(list,start,end) {
    const byMonth=new Map();
    list.forEach(r=>{
      if(r.date<start||r.date>end)return;
      const month=r.date.slice(0,7);
      if(!byMonth.has(month))byMonth.set(month,new Map());
      const people=byMonth.get(month),id=r.memberId||r.memberName;
      if(!people.has(id))people.set(id,{church:new Set(),homecell:new Set()});
      const m=people.get(id);
      if(r.attendance.some(x=>["Edinburgh AM","Edinburgh PM","Glasgow AM"].includes(x)))m.church.add(r.date);
      if(r.attendance.includes("Homecell"))m.homecell.add(r.date);
    });
    const months=[...byMonth.keys()].sort();
    return {categories:months.map(m=>{const [y,mo]=m.split("-").map(Number);return new Date(y,mo-1,1).toLocaleDateString(undefined,{month:"short",year:"2-digit"});}),church:months.map(m=>{const people=byMonth.get(m),s=new Set();people.forEach(v=>v.church.forEach(d=>s.add(d)));return s.size?[...people.values()].reduce((a,v)=>a+v.church.size,0)/s.size:0;}),homecell:months.map(m=>{const people=byMonth.get(m),s=new Set();people.forEach(v=>v.homecell.forEach(d=>s.add(d)));return s.size?[...people.values()].reduce((a,v)=>a+v.homecell.size,0)/s.size:0;})};
  }
  function monthlySnapshotTrend(list,start,end) {
    const months=new Map();
    list.forEach(r=>{
      if(!r.date||r.date<start||r.date>end)return;
      const month=r.date.slice(0,7);
      if(!months.has(month))months.set(month,new Map());
      const dates=months.get(month);
      if(!dates.has(r.date))dates.set(r.date,[]);
      dates.get(r.date).push(r);
    });
    const keys=[...months.keys()].sort(),labels=[],memberCounts=[],churchAverages=[],homecellAverages=[];
    keys.forEach(key=>{
      const dates=months.get(key),sundays=[...dates.keys()].sort();
      if(!sundays.length)return;
      const lastSunday=sundays[sundays.length-1],rows=dates.get(lastSunday);
      const memberIds=new Set(rows.map(r=>r.memberId||r.memberName).filter(Boolean));
      labels.push(new Date(Number(key.slice(0,4)),Number(key.slice(5,7))-1,1).toLocaleDateString(undefined,{month:"short",year:"2-digit"}));
      memberCounts.push(memberIds.size);
      const allDates=[...dates.keys()];
      const churchTotal=allDates.reduce((sum,date)=>sum+new Set(dates.get(date).filter(r=>r.attendance.some(x=>["Edinburgh AM","Edinburgh PM","Glasgow AM"].includes(x))).map(r=>r.memberId||r.memberName).filter(Boolean)).size,0);
      const homeTotal=allDates.reduce((sum,date)=>sum+new Set(dates.get(date).filter(r=>r.attendance.includes("Homecell")).map(r=>r.memberId||r.memberName).filter(Boolean)).size,0);
      churchAverages.push(allDates.length?churchTotal/allDates.length:0);
      homecellAverages.push(allDates.length?homeTotal/allDates.length:0);
    });
    return {keys,labels,memberCounts,churchAverages,homecellAverages};
  }

  function renderMembershipTrend(list,start,end) {
    const trend=monthlySnapshotTrend(list,start,end);
    if(membershipChart)membershipChart.destroy();
    const settings={
      members:{title:"Membership trend",subtitle:"Distinct members recorded on the final available Sunday of each month.",name:"Members",data:trend.memberCounts,format:v=>Math.round(v)},
      church:{title:"Church attendance trend",subtitle:"Average Church attendance per recorded Sunday, grouped by month.",name:"Church attendance",data:trend.churchAverages,format:v=>Number(v).toFixed(1)},
      homecell:{title:"Homecell attendance trend",subtitle:"Average Homecell attendance per recorded Sunday, grouped by month.",name:"Homecell attendance",data:trend.homecellAverages,format:v=>Number(v).toFixed(1)}
    };
    const selected=settings[activeTrendMetric];
    $("membership-trend-title").textContent=selected.title;
    $("membership-trend-subtitle").textContent=selected.subtitle;
    document.querySelectorAll("[data-trend]").forEach(button=>{
      const active=button.dataset.trend===activeTrendMetric;
      button.classList.toggle("active",active);button.setAttribute("aria-pressed",String(active));
    });
    membershipChart=new ApexCharts($("membership-trend-chart"),{
      chart:{type:"line",height:300,toolbar:{show:false},fontFamily:"inherit",events:{dataPointSelection:(event,ctx,config)=>{
        const month=trend.keys[config.dataPointIndex];if(!month)return;
        const monthRows=list.filter(r=>r.date.startsWith(month));
        let people;
        if(activeTrendMetric==="members"){
          const lastDate=monthRows.map(r=>r.date).sort().pop();
          people=memberSummaries(monthRows.filter(r=>r.date===lastDate),start,end);
        }else{
          people=memberSummaries(monthRows,start,end).filter(p=>activeTrendMetric==="church"?p.churchCount>0:p.homecellCount>0);
        }
        showMemberList(selected.name+" · "+trend.labels[config.dataPointIndex],activeTrendMetric==="members"?"Members recorded on the final available Sunday of the month":"Members represented in this monthly attendance trend",people);
      }}},
      series:[{name:selected.name,data:selected.data}],
      colors:["#2866a3"],stroke:{curve:"smooth",width:3},markers:{size:5},
      xaxis:{categories:trend.labels},yaxis:{min:0,labels:{formatter:v=>selected.format(v)}},
      dataLabels:{enabled:false},grid:{borderColor:"#edf1f5"},noData:{text:"No monthly data for this period."},
      tooltip:{y:{formatter:v=>selected.format(v)}}
    });
    membershipChart.render();
  }

  function renderHealthMetrics(list,start,end) {
    const sundays=sundaysBetween(start,end),latest=sundays.slice(-4),previous=sundays.slice(-8,-4);
    const members=memberSummaries(list,start,end);
    const churchPresent=(r)=>r.attendance.some(x=>["Edinburgh AM","Edinburgh PM","Glasgow AM"].includes(x));
    const notSeen=members.filter(m=>!list.some(r=>(r.memberId||r.memberName)===m.id&&latest.includes(r.date)&&churchPresent(r)));
    const homecells=new Map();
    members.forEach(m=>{
      const key=m.homecellName||"Unassigned";
      if(!homecells.has(key))homecells.set(key,{name:key,members:[],recent:0,previous:0});
      homecells.get(key).members.push(m);
    });
    function attendanceForHomecell(homecellName,dates) {
      const rows=list.filter(r=>r.homecellName===homecellName&&dates.includes(r.date)&&churchPresent(r));
      const perSunday=new Map();
      rows.forEach(r=>{if(!perSunday.has(r.date))perSunday.set(r.date,new Set());perSunday.get(r.date).add(r.memberId||r.memberName);});
      return dates.length?dates.reduce((sum,date)=>sum+(perSunday.get(date)?.size||0),0)/dates.length:0;
    }
    const declining=[...homecells.values()].filter(h=>{
      if(latest.length<4||previous.length<4)return false;
      h.recent=attendanceForHomecell(h.name,latest);h.previous=attendanceForHomecell(h.name,previous);
      return h.previous>0&&h.recent<h.previous;
    });
    const noChurch= [...homecells.values()].filter(h=>latest.length===4&&!h.members.some(m=>list.some(r=>(r.memberId||r.memberName)===m.id&&latest.includes(r.date)&&churchPresent(r))));
    const renderItem=(id,count,label,description,items,kind)=> {
      const row=document.createElement("button");row.type="button";row.className="health-metric-row";
      const number=document.createElement("strong");number.textContent=String(count);
      const copy=document.createElement("span");copy.className="health-metric-copy";
      const title=document.createElement("span");title.textContent=label;
      const note=document.createElement("small");note.textContent=description;
      copy.append(title,note);
      const arrow=document.createElement("span");arrow.className="health-metric-arrow";arrow.textContent="›";
      row.append(number,copy,arrow);
      row.addEventListener("click",()=>showMemberList(label,description,items.flatMap(item=>item.members||[item])));
      $( "health-metrics-list" ).append(row);
    };
    $("health-metrics-list").replaceChildren();
    renderItem("not-seen",notSeen.length,"Members not seen for 4 Sundays","No Church attendance in the latest four Sundays",notSeen);
    renderItem("declining",declining.length,"Homecells with falling Church attendance","Average weekly attendance is below the previous four Sundays",declining);
    renderItem("no-church",noChurch.length,"Homecells with no Church attendance","No members attended Church in the latest four Sundays",noChurch);
    if(sundays.length<8){
      const note=document.createElement("p");note.className="health-data-note";note.textContent="Falling-attendance indicators need at least eight Sundays in the selected period."; $("health-metrics-list").append(note);
    }
  }

  function memberSummaries(list,start,end) {
    const sundaySet=new Set(sundaysBetween(start,end)),map=new Map();
    list.forEach(r=>{
      if(!sundaySet.has(r.date))return;
      const id=r.memberId||r.memberName;if(!id)return;
      if(!map.has(id))map.set(id,{id,name:r.memberName,churchDates:new Set(),homecellDates:new Set(),zoneOverseer:r.zoneOverseer||"Unassigned",homecellName:r.homecellName||"Unassigned"});
      const m=map.get(id);
      if(r.attendance.some(x=>["Edinburgh AM","Edinburgh PM","Glasgow AM"].includes(x)))m.churchDates.add(r.date);
      if(r.attendance.includes("Homecell"))m.homecellDates.add(r.date);
    });
    return [...map.values()].map(m=>({...m,churchCount:m.churchDates.size,homecellCount:m.homecellDates.size}));
  }

  function showMemberList(title,description,members) {
    $("member-list-title").textContent=title;
    $("member-list-description").textContent=description+" · "+members.length+" members";
    const search=$("member-list-search"),list=$("member-list-items");
    function draw(){
      const term=search.value.trim().toLowerCase();
      const shown=members.filter(m=>m.name.toLowerCase().includes(term)).sort((a,b)=>a.name.localeCompare(b.name));
      list.replaceChildren();
      if(!shown.length){const li=document.createElement("li");li.className="member-list-empty";li.textContent="No matching members.";list.append(li);return;}
      shown.forEach(m=>{
        const li=document.createElement("li"),name=document.createElement("strong"),detail=document.createElement("small");
        name.textContent=m.name;detail.textContent=[m.zoneOverseer,m.homecellName].filter(Boolean).join(" · ");li.append(name,detail);list.append(li);
      });
    }
    search.value="";search.oninput=draw;draw();
    const dialog=$("member-list-dialog");if(!dialog.open)dialog.showModal();
  }

  function renderZoneSummary(members) {
    const zones=new Map();
    members.forEach(m=>{
      const key=m.zoneOverseer||"Unassigned";
      if(!zones.has(key))zones.set(key,{name:key,members:[],church:0,homecell:0});
      const z=zones.get(key);z.members.push(m);if(m.churchCount)z.church++;if(m.homecellCount)z.homecell++;
    });
    const body=$("zone-summary-body");body.replaceChildren();
    [...zones.values()].sort((a,b)=>a.name.localeCompare(b.name)).forEach(z=>{
      const church=z.members.length?Math.round(z.church/z.members.length*100):0;
      const home=z.members.length?Math.round(z.homecell/z.members.length*100):0;
      const status=church<50?"Needs help":church<70?"Watch":"On track";
      const tr=document.createElement("tr");tr.tabIndex=0;tr.setAttribute("role","button");
      [z.name,String(z.members.length),church+"%",home+"%",status].forEach((value,index)=>{const td=document.createElement("td");td.textContent=value;if(index===0)td.className="zone-name";tr.append(td);});
      const open=()=>showMemberList(z.name,"Zone members",z.members);
      tr.addEventListener("click",open);tr.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();open();}});
      body.append(tr);
    });
    if(!zones.size){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=5;td.textContent="No zone data for this selection.";tr.append(td);body.append(tr);}
  }

  function renderCharts(list,start,end,m) {
    const trend=monthlyTrend(list,start,end);
    if(trendChart)trendChart.destroy();
    trendChart=new ApexCharts($("attendance-trend-chart"),{
      chart:{type:"line",height:290,toolbar:{show:false},fontFamily:"inherit",events:{dataPointSelection:(event,ctx,config)=>{
        const monthKey=trend.monthKeys[config.dataPointIndex],category=config.seriesIndex===0?"church":"homecell";
        const people=memberSummaries(list.filter(r=>r.date.startsWith(monthKey)),start,end).filter(p=>category==="church"?p.churchCount>0:p.homecellCount>0);
        showMemberList(category+" attendance · "+trend.categories[config.dataPointIndex],"Members represented by this monthly point",people);
      }}},
      series:[{name:"Church",data:trend.church},{name:"Homecell",data:trend.homecell}],
      colors:["#315f9b","#2d9b78"],stroke:{curve:"smooth",width:3},markers:{size:5},
      xaxis:{categories:trend.categories},yaxis:{min:0,labels:{formatter:v=>Math.round(v)}},
      legend:{position:"top"},noData:{text:"No attendance data for this period."},dataLabels:{enabled:false},grid:{borderColor:"#edf1f5"}
    });
    trendChart.render();
    function consistencyOptions(key){return {
      chart:{type:"bar",height:300,toolbar:{show:false},fontFamily:"inherit",events:{dataPointSelection:(event,ctx,config)=>{
        const denominator=sundaysBetween(start,end).length;
        const people=memberSummaries(list,start,end).filter(p=>{const pct=denominator?p[key+"Count"]/denominator*100:0;const band=pct>=90?0:pct>=75?1:pct>=50?2:pct>=25?3:pct>0?4:5;return band===config.dataPointIndex;});
        showMemberList(key+" consistency · "+BAND_LABELS[config.dataPointIndex],"Members in this consistency band",people);
      }}},
      plotOptions:{bar:{horizontal:true,borderRadius:5,distributed:true,barHeight:"58%"}},
      dataLabels:{enabled:true,formatter:v=>Math.round(v),style:{fontSize:"12px"}},
      xaxis:{categories:BAND_LABELS,labels:{formatter:v=>Math.round(v)}},legend:{show:false},grid:{borderColor:"#edf1f5"},
      colors:["#287a62","#438d79","#668ba8","#d09a45","#c87955","#aeb8c5"],noData:{text:"No members in this selection."}
    };}
    if(churchChart)churchChart.destroy();
    churchChart=new ApexCharts($("church-consistency-chart"),{...consistencyOptions("church"),series:[{name:"Members",data:m.church.distribution}]});churchChart.render();
    if(homecellChart)homecellChart.destroy();
    homecellChart=new ApexCharts($("homecell-consistency-chart"),{...consistencyOptions("homecell"),series:[{name:"Members",data:m.homecell.distribution}]});homecellChart.render();
  }
  function update() {
    const start=$("attendance-start").value,end=$("attendance-end").value;
    if(!start||!end||start>end){$("attendance-status").textContent="Please choose a valid date range.";$("attendance-status").classList.add("error");return;}
    const filtered=getFiltered(),m=metrics(filtered,start,end),people=memberSummaries(filtered,start,end);
    const church=people.filter(p=>p.churchCount>0),home=people.filter(p=>p.homecellCount>0);
    const churchRate=people.length?Math.round(church.length/people.length*100):0,homeRate=people.length?Math.round(home.length/people.length*100):0;
    $("kpi-total-members").textContent=people.length.toLocaleString();
    $("kpi-church-average").textContent=m.church.average.toFixed(1);$("kpi-homecell-average").textContent=m.homecell.average.toFixed(1);
    $("kpi-church-reach").textContent=m.church.reach.toLocaleString();$("kpi-homecell-reach").textContent=m.homecell.reach.toLocaleString();
    $("kpi-church-rate").textContent=churchRate+"%";$("kpi-homecell-rate").textContent=homeRate+"%";
    $("attendance-period-note").textContent=m.sundays+" Sundays in selected period · "+m.members.toLocaleString()+" members represented by the selected records";
    $("attendance-footnote").textContent="Attendance rates show unique members attending at least once during the selected period. Consistency is Sundays attended ÷ "+m.sundays+" Sundays.";
    const recent=new Set(sundaysBetween(start,end).slice(-4));
    const attention=people.filter(p=>!filtered.some(r=>(r.memberId||r.memberName)===p.id&&recent.has(r.date)&&r.attendance.some(x=>["Edinburgh AM","Edinburgh PM","Glasgow AM"].includes(x))));
    $("needs-attention-count").textContent=attention.length.toLocaleString();
    $("metric-total-members").onclick=()=>showMemberList("Members in scope","All members represented in this selection",people);
    $("metric-church-average").onclick=()=>showMemberList("Church attendance","Members attending Church at least once",church);
    $("metric-homecell-average").onclick=()=>showMemberList("Homecell attendance","Members attending Homecell at least once",home);
    $("metric-church-reach").onclick=()=>showMemberList("Church reach","Unique members attending Church",church);
    $("metric-homecell-reach").onclick=()=>showMemberList("Homecell reach","Unique members attending Homecell",home);
    $("metric-church-rate").onclick=()=>showMemberList("Church attendance rate","Members counted in Church reach",church);
    $("metric-homecell-rate").onclick=()=>showMemberList("Homecell attendance rate","Members counted in Homecell reach",home);
    $("metric-needs-attention").onclick=()=>showMemberList("Needs attention","No Church attendance in the latest four Sundays",attention);
    renderZoneSummary(people);renderCharts(filtered,start,end,m);renderMembershipTrend(filtered,start,end);renderHealthMetrics(filtered,start,end);$("attendance-status").classList.remove("error");
  }
  function resetFilters() {
    const range=dateRange(records);if(!range)return;
    $("attendance-start").value=range.min.slice(0,4)+"-01-01";
    $("attendance-end").value=range.max;
    ["filter-church","filter-zone-pastor","filter-zone-overseer","filter-zone-supervisor","filter-homecell-leader","filter-homecell"].forEach(id=>$(id).value="");
    update();
  }
  async function load() {
    $("attendance-status").hidden=false;
    $("attendance-content").hidden=true;
    $("attendance-status").classList.remove("error");
    $("attendance-status").innerHTML='<span class="spinner-border spinner-border-sm"></span> Loading attendance records…';

    let cached = null;
    try {
      cached = await readAttendanceCache();
      if (cached.records.length) {
        showRecords(cached.records);
        if (cacheIsFresh(cached.refreshedAt)) {
          return;
        }
        $("attendance-status").hidden = false;
        $("attendance-status").textContent = "Showing saved attendance while checking for updates…";
      }
    } catch (cacheError) {
      console.warn("Attendance cache could not be read:", cacheError);
    }

    try {
      const freshRecords = await fetchAttendance();
      if (!freshRecords.length) throw new Error("No attendance records were returned from Knack.");
      showRecords(freshRecords);
      try {
        await writeAttendanceCache(freshRecords);
      } catch (cacheError) {
        console.warn("Attendance data loaded, but could not be saved to IndexedDB:", cacheError);
      }
    } catch (error) {
      if (cached && cached.records.length) {
        showRecords(cached.records);
        $("attendance-status").hidden = false;
        $("attendance-status").classList.add("error");
        $("attendance-status").textContent = "Showing saved attendance because Knack could not be refreshed: " + error.message;
        console.error("Attendance refresh failed; using saved data:", error);
      } else {
        $("attendance-status").classList.add("error");
        $("attendance-status").textContent = "Unable to load attendance: " + error.message;
        console.error("Attendance dashboard load failed:", error);
      }
    }
  }
  document.addEventListener("DOMContentLoaded",()=>{
    ["attendance-start","attendance-end","filter-church","filter-zone-pastor","filter-zone-overseer","filter-zone-supervisor","filter-homecell-leader","filter-homecell"].forEach(id=>$(id).addEventListener("change",update));
    $("attendance-reset").addEventListener("click",resetFilters);
    $("member-list-close").addEventListener("click",()=>$("member-list-dialog").close());
    document.querySelectorAll("[data-trend]").forEach(button=>button.addEventListener("click",()=>{activeTrendMetric=button.dataset.trend;const start=$("attendance-start").value,end=$("attendance-end").value;renderMembershipTrend(getFiltered(),start,end);}));
    load();
  });
})();