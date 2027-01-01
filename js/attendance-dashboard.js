/* CRC Attendance Dashboard — isolated PWA page module */
(function () {
  "use strict";
  const OBJECT_KEY = "object_13";
  const FIELD = { date:"field_234", attendance:"field_462", member:"field_96", homecell:"field_92", church:"field_994", zonePastor:"field_1027", zoneOverseer:"field_970", zoneSupervisor:"field_1028", homecellLeader:"field_1029" };
  const $ = id => document.getElementById(id);
  let records = [];
  let trendChart = null;
  let churchChart = null;
  let homecellChart = null;
  let activePerspective = "church";
  let activeZone = "";
  let activeHomecell = "";
  let activeMember = "";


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
  function optionsFor(id,key,label,source) {
    const select=$(id),previous=select.value;
    const values=[...new Set(source.map(record=>record[key]).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
    select.replaceChildren(new Option(label,""));
    values.forEach(value=>select.add(new Option(value,value)));
    select.value=values.includes(previous)?previous:"";
  }
  const DASHBOARD_FILTERS=[
    ["filter-church","church","All churches"],
    ["filter-zone-pastor","zonePastor","All zone pastors"],
    ["filter-zone-overseer","zoneOverseer","All zone overseers"],
    ["filter-zone-supervisor","zoneSupervisor","All zone supervisors"],
    ["filter-homecell-leader","homecellLeader","All Homecell leaders"],
    ["filter-homecell","homecellName","All Homecells"]
  ];
  function refreshDashboardFilters() {
    const start=$("attendance-start").value,end=$("attendance-end").value;
    let scoped=records.filter(record=>(!start||record.date>=start)&&(!end||record.date<=end));
    DASHBOARD_FILTERS.forEach(([id,key,label])=>{
      optionsFor(id,key,label,scoped);
      const selected=$(id).value;
      if(selected)scoped=scoped.filter(record=>record[key]===selected);
    });
  }
  function applyPerformancePeriod(months) {
    const range=dateRange(records);if(!range)return;
    const end=new Date(range.max+"T12:00:00");
    const start=new Date(end.getFullYear(),end.getMonth()-(Number(months)-1),1);
    $("attendance-start").value=iso(start);
    $("attendance-end").value=range.max;
    refreshDashboardFilters();
    update();
  }
  function fillPerspectiveSelect(id,items,placeholder,selected) {
    const select=$(id);select.replaceChildren(new Option(placeholder,""));
    items.forEach(item=>select.add(new Option(item.label,item.value)));
    if(items.some(item=>item.value===selected))select.value=selected;
    else select.value="";
  }
  function populateFilters() {
    refreshDashboardFilters();
    const zones=[...new Set(records.map(r=>r.zoneOverseer).filter(Boolean))].sort();
    fillPerspectiveSelect("perspective-zone",zones.map(v=>({value:v,label:v})),"Choose a Zone",activeZone);
    activeZone=$("perspective-zone").value;
    refreshHomecellChoices();
    refreshMemberChoices();
  }
  function homecellKey(record) {
    const leader=String(record.homecellLeader||"").trim().toLocaleLowerCase();
    if(leader)return "leader:"+leader;
    return "unassigned:"+JSON.stringify([record.zoneOverseer||"",record.homecellName||""]);
  }
  function memberKey(record) { return record.memberId || record.memberName; }
  function recordForHomecell(key) {
    const scoped=activeZone?records.filter(record=>record.zoneOverseer===activeZone):records;
    return scoped.find(record=>homecellKey(record)===key)||null;
  }
  function recordForMember(key) {
    let scoped=records.filter(record=>memberKey(record)===key);
    if(activeZone)scoped=scoped.filter(record=>record.zoneOverseer===activeZone);
    if(activeHomecell)scoped=scoped.filter(record=>homecellKey(record)===activeHomecell);
    return scoped[0]||null;
  }
  function setContextFromMember(key) {
    const record=recordForMember(key);
    if(!record)return;
    activeZone=record.zoneOverseer||"";
    activeHomecell=record.homecellName?homecellKey(record):"";
  }
  function getFiltered() {
    const start=$("attendance-start").value,end=$("attendance-end").value;
    const filters=[["filter-church","church"],["filter-zone-pastor","zonePastor"],["filter-zone-overseer","zoneOverseer"],["filter-zone-supervisor","zoneSupervisor"],["filter-homecell-leader","homecellLeader"],["filter-homecell","homecellName"]];
    return records.filter(r=>{
      const inDate=(!start||r.date>=start)&&(!end||r.date<=end);
      const inExistingScope=filters.every(([id,key])=>!$(id).value||r[key]===$(id).value);
      // Preserve the parent scope at every level: Zone -> Homecell -> Member.
      const inZone=!activeZone||r.zoneOverseer===activeZone;
      const inHomecell=!activeHomecell||homecellKey(r)===activeHomecell;
      const inPerspective=activePerspective==="church"||
        (activePerspective==="zone"&&inZone)||
        (activePerspective==="homecell"&&inZone&&inHomecell)||
        (activePerspective==="member"&&inZone&&inHomecell&&memberKey(r)===activeMember);
      return inDate&&inExistingScope&&inPerspective;
    });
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
      if(!r.date||r.date<start||r.date>end)return;
      const month=r.date.slice(0,7);
      if(!byMonth.has(month))byMonth.set(month,new Map());
      const byDate=byMonth.get(month);
      if(!byDate.has(r.date))byDate.set(r.date,new Map());
      const byMember=byDate.get(r.date),id=r.memberId||r.memberName;
      if(!id)return;
      if(!byMember.has(id))byMember.set(id,{church:false,homecell:false});
      const member=byMember.get(id);
      if(r.attendance.some(x=>["Edinburgh AM","Edinburgh PM","Glasgow AM"].includes(x)))member.church=true;
      if(r.attendance.includes("Homecell"))member.homecell=true;
    });
    const months=[...byMonth.keys()].sort();
    const church=[],homecell=[],uniqueChurchMembers=[];
    months.forEach(month=>{
      const dates=[...byMonth.get(month).values()];
      const churchCounts=dates.map(day=>[...day.values()].filter(member=>member.church).length);
      const homecellCounts=dates.map(day=>[...day.values()].filter(member=>member.homecell).length);
      const monthDates=[...byMonth.get(month).keys()].sort();
      const finalSunday=monthDates[monthDates.length-1];
      const monthEndMembers=new Set(byMonth.get(month).get(finalSunday).keys());
      church.push(churchCounts.length?churchCounts.reduce((sum,count)=>sum+count,0)/churchCounts.length:0);
      homecell.push(homecellCounts.length?homecellCounts.reduce((sum,count)=>sum+count,0)/homecellCounts.length:0);
      uniqueChurchMembers.push(monthEndMembers.size);
    });
    return {
      monthKeys:months,
      categories:months.map(month=>{const [year,monthNumber]=month.split("-").map(Number);return new Date(year,monthNumber-1,1).toLocaleDateString(undefined,{month:"short",year:"2-digit"});}),
      church,homecell,uniqueChurchMembers
    };
  }
  function memberSummaries(list,start,end) {
    const sundaySet=new Set(sundaysBetween(start,end)),map=new Map();
    list.forEach(r=>{
      if(!sundaySet.has(r.date))return;
      const id=r.memberId||r.memberName;if(!id)return;
      if(!map.has(id))map.set(id,{id,name:r.memberName,churchDates:new Set(),homecellDates:new Set(),zoneOverseer:r.zoneOverseer||"Unassigned",homecellName:r.homecellName||"Unassigned",homecellLeader:r.homecellLeader||"",homecellId:r.homecellId||""});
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
      const open=()=>{activeZone=z.name;activePerspective="zone";syncPerspective();update();};
      tr.addEventListener("click",open);tr.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();open();}});
      body.append(tr);
    });
    if(!zones.size){const tr=document.createElement("tr"),td=document.createElement("td");td.colSpan=5;td.textContent="No zone data for this selection.";tr.append(td);body.append(tr);}
  }

  function renderHomecellSummary(members) {
    const groups=new Map();
    members.forEach(member=>{
      const key=JSON.stringify([member.zoneOverseer||"",homecellKey(member)]);
      if(!groups.has(key))groups.set(key,{key,name:member.homecellName||"Unassigned",zone:member.zoneOverseer||"",members:[],church:0,homecell:0});
      const group=groups.get(key);group.members.push(member);
      if(member.churchCount)group.church++;if(member.homecellCount)group.homecell++;
    });
    const body=$("homecell-summary-body");body.replaceChildren();
    [...groups.values()].sort((a,b)=>a.zone.localeCompare(b.zone)||a.name.localeCompare(b.name)).forEach(group=>{
      const church=group.members.length?Math.round(group.church/group.members.length*100):0;
      const home=group.members.length?Math.round(group.homecell/group.members.length*100):0;
      const signal=home<40?"Review":home<65?"Watch":"Steady";
      const row=document.createElement("tr");row.tabIndex=0;row.setAttribute("role","button");
      [group.name, String(group.members.length),church+"%",home+"%",signal].forEach((value,index)=>{const cell=document.createElement("td");cell.textContent=value;if(index===0)cell.className="zone-name";row.append(cell);});
      const open=()=>{
        const source=group.members[0];
        activeZone=source.zoneOverseer==="Unassigned"?"":source.zoneOverseer;
        activeHomecell=homecellKey(source);
        activeMember="";activePerspective="homecell";syncPerspective();update();
      };
      row.addEventListener("click",open);row.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();open();}});
      body.append(row);
    });
    if(!groups.size){const row=document.createElement("tr"),cell=document.createElement("td");cell.colSpan=5;cell.textContent="No Homecell data in this selection.";row.append(cell);body.append(row);}
  }
  function refreshHomecellChoices() {
    const scoped=activeZone?records.filter(record=>record.zoneOverseer===activeZone):records;
    const unique=new Map();
    scoped.filter(record=>record.homecellName).forEach(record=>{
      const key=homecellKey(record);
      if(!unique.has(key))unique.set(key,{value:key,label:record.homecellName+(record.homecellLeader?" · "+record.homecellLeader:"")});
    });
    fillPerspectiveSelect("perspective-homecell",[...unique.values()].sort((a,b)=>a.label.localeCompare(b.label)),"Choose a Homecell",activeHomecell);
    activeHomecell=$("perspective-homecell").value;
  }
  function refreshMemberChoices() {
    let scoped=records;
    if(activeHomecell)scoped=scoped.filter(record=>homecellKey(record)===activeHomecell&&(!activeZone||record.zoneOverseer===activeZone));
    else if(activeZone)scoped=scoped.filter(record=>record.zoneOverseer===activeZone);
    const members=[...new Map(scoped.map(record=>[memberKey(record),{value:memberKey(record),label:record.memberName}])).values()].sort((a,b)=>a.label.localeCompare(b.label));
    fillPerspectiveSelect("perspective-member",members,"Choose a member",activeMember);
    activeMember=$("perspective-member").value;
  }
  function syncPerspective() {
    if(activePerspective==="zone"||activePerspective==="homecell")refreshHomecellChoices();
    refreshMemberChoices();
    const selectedHomecell=activeHomecell?recordForHomecell(activeHomecell):null;
    if(selectedHomecell)activeZone=selectedHomecell.zoneOverseer||activeZone;
    const selectedMember=activePerspective==="member"?recordForMember(activeMember):null;
    if(selectedMember)setContextFromMember(activeMember);
    document.querySelectorAll(".perspective-tab").forEach(tab=>{
      const selected=tab.dataset.perspective===activePerspective;
      tab.classList.toggle("active",selected);tab.setAttribute("aria-selected",String(selected));
    });
    $("perspective-zone-wrap").hidden=activePerspective!=="zone";
    $("perspective-homecell-wrap").hidden=activePerspective!=="homecell";
    $("perspective-member-wrap").hidden=activePerspective!=="member";
    const memberName=selectedMember?selectedMember.memberName:(($("perspective-member").selectedOptions[0]||{}).textContent||"Select member");
    const names={church:"Church overview",zone:"Church › "+(activeZone||"Select Zone"),homecell:"Church › "+(activeZone||"Select Zone")+" › Homecell › "+((recordForHomecell(activeHomecell)||{}).homecellName||"Select Homecell"),member:"Church › "+(activeZone||"Select Zone")+" › "+((recordForHomecell(activeHomecell)||{}).homecellName||"Unassigned")+" › "+memberName};
    $("perspective-breadcrumb").textContent=names[activePerspective];
    $("zone-summary-panel").hidden=activePerspective!=="church";
    $("homecell-summary-panel").hidden=!(activePerspective==="church"||activePerspective==="zone");
    $("needs-attention-panel").hidden=activePerspective==="member";
    $("trend-heading").textContent=activePerspective==="church"?"Church growth and attendance":activePerspective==="zone"?"Zone growth and attendance":activePerspective==="homecell"?"Homecell growth and attendance":"Member attendance history";
    $("trend-description").textContent=activePerspective==="church"?"Membership and average attendance trends across CRC.":activePerspective==="zone"?"Trends for the selected Zone.":activePerspective==="homecell"?"Trends for the selected Homecell.":"Church and Homecell attendance for the selected member.";
  }

  function trendSignal(values) {
    const valid=values.filter(value=>Number.isFinite(value));
    if(valid.length<2)return {status:"Not enough data",kind:"neutral",change:null,latest:valid.at(-1)};
    const previous=valid[valid.length-2],latest=valid[valid.length-1];
    if(previous===0)return {status:latest>0?"Growing":"Stable",kind:latest>0?"positive":"neutral",change:null,latest};
    const change=((latest-previous)/Math.abs(previous))*100;
    if(change>1)return {status:"Growing",kind:"positive",change,latest};
    if(change< -1)return {status:"Declining",kind:"negative",change,latest};
    return {status:"Stable",kind:"neutral",change,latest};
  }
  function renderChurchHealthSignals(trend) {
    const items=[
      {key:"members",values:trend.uniqueChurchMembers},
      {key:"church",values:trend.church},
      {key:"homecell",values:trend.homecell}
    ];
    items.forEach(item=>{
      const signal=trendSignal(item.values);
      const value=Number.isFinite(signal.latest)?(item.key==="members"?Math.round(signal.latest).toLocaleString():signal.latest.toFixed(1)):"—";
      const detail=signal.change===null?"Compared with previous available month":(signal.change>0?"+":"")+signal.change.toFixed(1)+"% vs previous month";
      $("signal-"+item.key+"-value").textContent=value;
      $("signal-"+item.key+"-detail").textContent=detail;
      const status=$("signal-"+item.key+"-status");
      status.textContent=signal.status;status.className="health-status "+signal.kind;
    });
  }
  function renderCharts(list,start,end,m) {
    const trend=monthlyTrend(list,start,end);
    if(activePerspective==="church")renderChurchHealthSignals(trend);
    if(trendChart)trendChart.destroy();
    trendChart=new ApexCharts($("attendance-trend-chart"),{
      chart:{type:"line",height:290,toolbar:{show:false},fontFamily:"inherit",events:{dataPointSelection:(event,ctx,config)=>{
        const monthKey=trend.monthKeys[config.dataPointIndex];
        const category=config.seriesIndex===0?"church":config.seriesIndex===1?"homecell":"uniqueChurch";
        const people=memberSummaries(list.filter(r=>r.date.startsWith(monthKey)),start,end).filter(p=>category==="church"||category==="uniqueChurch"?p.churchCount>0:p.homecellCount>0);
        const label=category==="uniqueChurch"?"Unique Members":category==="church"?"Average Church attendance":"Average Homecell attendance";
        showMemberList(label+" · "+trend.categories[config.dataPointIndex],"Members represented by this monthly point",people);
      }}},
      series:[
        {name:"Avg Church Attendance",data:trend.church},
        {name:"Avg Homecell Attendance",data:trend.homecell},
        {name:"Unique Members",data:trend.uniqueChurchMembers}
      ],
      colors:["#315f9b","#2d9b78","#d28b3c"],stroke:{curve:"smooth",width:3},markers:{size:5},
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
    renderZoneSummary(people);renderHomecellSummary(people);renderCharts(filtered,start,end,m);$("attendance-status").classList.remove("error");
  }
  function resetFilters() {
    const range=dateRange(records);if(!range)return;
    DASHBOARD_FILTERS.forEach(([id])=>$(id).value="");
    $("attendance-period").value="12";
    applyPerformancePeriod(12);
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
    $("attendance-period").addEventListener("change",event=>{
      if(event.target.value!=="custom")applyPerformancePeriod(Number(event.target.value));
    });
    ["attendance-start","attendance-end"].forEach(id=>$(id).addEventListener("change",()=>{
      $("attendance-period").value="custom";
      refreshDashboardFilters();
      update();
    }));
    DASHBOARD_FILTERS.forEach(([id],index)=>$(id).addEventListener("change",()=>{
      // Rebuild this filter and every child from the current parent scope.
      const previous=DASHBOARD_FILTERS.slice(index+1).map(([child])=>[child,$(child).value]);
      refreshDashboardFilters();
      previous.forEach(([child,value])=>{if([...$(child).options].some(option=>option.value===value))$(child).value=value;});
      refreshDashboardFilters();
      update();
    }));
    $("attendance-reset").addEventListener("click",resetFilters);
    $("member-list-close").addEventListener("click",()=>$("member-list-dialog").close());
    document.querySelectorAll(".perspective-tab").forEach(tab=>tab.addEventListener("click",()=>{
      activePerspective=tab.dataset.perspective;
      if(activePerspective==="church"){activeZone="";activeHomecell="";activeMember="";}
      if(activePerspective==="zone"&&!activeZone)activeZone=$("perspective-zone").value;
      if(activePerspective==="homecell"&&!activeHomecell)activeHomecell=$("perspective-homecell").value;
      syncPerspective();
      if(activePerspective==="member"&&!activeMember){
        const memberSelect=$("perspective-member");
        if(memberSelect.options.length>1)memberSelect.selectedIndex=1;
        activeMember=memberSelect.value;setContextFromMember(activeMember);
        syncPerspective();
      }
      update();
    }));
    $("perspective-zone").addEventListener("change",event=>{activeZone=event.target.value;activeHomecell="";activeMember="";activePerspective="zone";syncPerspective();update();});
    $("perspective-homecell").addEventListener("change",event=>{
      activeHomecell=event.target.value;
      const homecellRecord=recordForHomecell(activeHomecell);
      if(homecellRecord)activeZone=homecellRecord.zoneOverseer||"";
      activeMember="";
      activePerspective="homecell";syncPerspective();update();
    });
    $("perspective-member").addEventListener("change",event=>{
      activeMember=event.target.value;setContextFromMember(activeMember);
      activePerspective="member";syncPerspective();update();
    });

    syncPerspective();
    load();
  });
})();
