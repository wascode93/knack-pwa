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
    if (!refreshedAt || Date.now() - refreshedAt >= CACHE_MAX_AGE) return false;
    // Refresh once each Sunday, while retaining the saved data if the network is unavailable.
    const refreshed = new Date(refreshedAt);
    const now = new Date();
    const refreshedSunday = refreshed.getDay() === 0;
    const refreshedThisWeek = refreshedSunday &&
      refreshed.getFullYear() === now.getFullYear() &&
      refreshed.getMonth() === now.getMonth() &&
      Math.floor((now - refreshed) / (24 * 60 * 60 * 1000)) < 7;
    return now.getDay() !== 0 || refreshedThisWeek;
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
    const sundays=sundaysBetween(start,end), sundaySet=new Set(sundays), members=new Map();
    list.forEach(r=>{
      if(!sundaySet.has(r.date))return;
      const id=r.memberId||r.memberName;
      if(!id)return;
      if(!members.has(id))members.set(id,{church:new Set(),homecell:new Set(),name:r.memberName});
      const m=members.get(id);
      if(r.attendance.some(x=>["Edinburgh AM","Edinburgh PM","Glasgow AM"].includes(x)))m.church.add(r.date);
      if(r.attendance.includes("Homecell"))m.homecell.add(r.date);
    });
    function category(key) {
      const dist=[0,0,0,0,0,0];let total=0,reach=0;
      members.forEach(m=>{
        const n=m[key].size,p=sundays.length?n/sundays.length*100:0;total+=n;if(n)reach++;
        const ix=p>=90?0:p>=75?1:p>=50?2:p>=25?3:p>0?4:5;dist[ix]++;
      });
      return {average:sundays.length?total/sundays.length:0,reach,distribution:dist};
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
  function renderCharts(list,start,end,m) {
    const trend=monthlyTrend(list,start,end);
    if(trendChart)trendChart.destroy();
    trendChart=new ApexCharts($("attendance-trend-chart"),{chart:{type:"line",height:290,toolbar:{show:false},fontFamily:"inherit"},series:[{name:"Church",data:trend.church},{name:"Homecell",data:trend.homecell}],colors:["#315f9b","#2d9b78"],stroke:{curve:"smooth",width:3},markers:{size:4},xaxis:{categories:trend.categories},yaxis:{min:0,labels:{formatter:v=>Math.round(v)}},legend:{position:"top"},noData:{text:"No attendance data for this period."},dataLabels:{enabled:false},grid:{borderColor:"#edf1f5"}});
    trendChart.render();
    const common={chart:{type:"bar",height:300,toolbar:{show:false},fontFamily:"inherit"},plotOptions:{bar:{horizontal:true,borderRadius:5,distributed:true,barHeight:"58%"}},dataLabels:{enabled:true,formatter:v=>Math.round(v),style:{fontSize:"12px"}},xaxis:{categories:BAND_LABELS,labels:{formatter:v=>Math.round(v)}},legend:{show:false},grid:{borderColor:"#edf1f5"},colors:["#287a62","#438d79","#668ba8","#d09a45","#c87955","#aeb8c5"],noData:{text:"No members in this selection."}};
    if(churchChart)churchChart.destroy();
    churchChart=new ApexCharts($("church-consistency-chart"),{...common,series:[{name:"Members",data:m.church.distribution}]});churchChart.render();
    if(homecellChart)homecellChart.destroy();
    homecellChart=new ApexCharts($("homecell-consistency-chart"),{...common,series:[{name:"Members",data:m.homecell.distribution}]});homecellChart.render();
  }
  function update() {
    const start=$("attendance-start").value,end=$("attendance-end").value;
    if(!start||!end||start>end){$("attendance-status").textContent="Please choose a valid date range."; $("attendance-status").classList.add("error");return;}
    const filtered=getFiltered(),m=metrics(filtered,start,end);
    $("kpi-church-average").textContent=m.church.average.toFixed(1);
    $("kpi-homecell-average").textContent=m.homecell.average.toFixed(1);
    $("kpi-church-reach").textContent=m.church.reach.toLocaleString();
    $("kpi-homecell-reach").textContent=m.homecell.reach.toLocaleString();
    $("attendance-period-note").textContent=m.sundays+" Sundays in selected period · "+m.members.toLocaleString()+" members represented by the selected records";
    $("attendance-footnote").textContent="Consistency is calculated as Sundays attended ÷ "+m.sundays+" Sundays in the selected date range. A member is counted once per Sunday in each category.";
    renderCharts(filtered,start,end,m);
    $("attendance-status").classList.remove("error");
  }
  function resetFilters() {
    const range=dateRange(records);if(!range)return;
    $("attendance-start").value=range.min.slice(0,4)+"-01-01";
    $("attendance-end").value=range.max;
    ["filter-church","filter-zone-pastor","filter-zone-overseer","filter-zone-supervisor","filter-homecell-leader","filter-homecell"].forEach(id=>$(id).value="");
    update();
  }
  async function load(force) {
    const button=$("attendance-refresh");
    button.disabled=true;
    $("attendance-status").hidden=false;
    $("attendance-content").hidden=true;
    $("attendance-status").classList.remove("error");
    $("attendance-status").innerHTML='<span class="spinner-border spinner-border-sm"></span> '+(force?"Refreshing":"Loading")+' attendance records…';

    let cached = null;
    if (!force) {
      try {
        cached = await readAttendanceCache();
        if (cached.records.length) {
          showRecords(cached.records);
          if (cacheIsFresh(cached.refreshedAt)) {
            button.disabled = false;
            return;
          }
          $("attendance-status").hidden = false;
          $("attendance-status").textContent = "Showing saved attendance while checking for updates…";
        }
      } catch (cacheError) {
        console.warn("Attendance cache could not be read:", cacheError);
      }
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
    } finally {
      button.disabled = false;
    }
  }
  document.addEventListener("DOMContentLoaded",()=>{
    ["attendance-start","attendance-end","filter-church","filter-zone-pastor","filter-zone-overseer","filter-zone-supervisor","filter-homecell-leader","filter-homecell"].forEach(id=>$(id).addEventListener("change",update));
    $("attendance-refresh").addEventListener("click",()=>load(true));
    $("attendance-reset").addEventListener("click",resetFilters);
    load(false);
  });
})();