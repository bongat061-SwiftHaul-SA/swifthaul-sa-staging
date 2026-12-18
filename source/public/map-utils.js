// Render the exact road geometry returned by OSRM for quotes and delivery previews.
(() => {
  let mapsReady;
  function loadGoogleMaps() {
    const shared = window.SwiftHaulGoogleMaps?.load;
    if (typeof shared !== 'function') return Promise.reject(new Error('The shared Google Maps loader is unavailable.'));
    return shared();
  }
  function renderMapLibre(element, points, handle, onTileError) {
    if (!window.maplibregl) throw new Error('The map is unavailable. Please check your connection and try again.');
    const map = new maplibregl.Map({
      container:element,
      style:{version:8,sources:{base:{type:'raster',tiles:['https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png'],tileSize:256,attribution:'© OpenStreetMap contributors © CARTO'}},layers:[{id:'base-raster',type:'raster',source:'base'}]},
      center:[points.pickup.lng,points.pickup.lat],zoom:12,attributionControl:true,dragRotate:false,pitchWithRotate:false,maxPitch:0
    });
    handle.map=map;
    map.addControl(new maplibregl.NavigationControl({showCompass:false}),'top-right');
    const marker=(p,label,color)=>{const el=document.createElement('div');el.textContent=label;el.setAttribute('aria-label',label==='P'?'Pickup':'Drop-off');el.style.cssText='width:30px;height:30px;border:3px solid #fff;border-radius:50%;background:'+color+';color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;box-shadow:0 2px 9px #0005';new maplibregl.Marker({element:el,anchor:'center'}).setLngLat([p.lng,p.lat]).addTo(map);};
    marker(points.pickup,'P','#21664e');marker(points.dropoff,'D','#2475c7');
    map.on('load',()=>{
      if(handle.cancelled)return;
      const feature={type:'Feature',properties:{source:'OSRM'},geometry:{type:'LineString',coordinates:points.path.map(p=>[p.lng,p.lat])}};
      map.addSource('osrm-road-route',{type:'geojson',data:feature});
      map.addLayer({id:'osrm-road-route-casing',type:'line',source:'osrm-road-route',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#fff','line-width':8}});
      map.addLayer({id:'osrm-road-route-line',type:'line',source:'osrm-road-route',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#176b52','line-width':5}});
      const bounds=new maplibregl.LngLatBounds();
      points.path.forEach(p=>bounds.extend([p.lng,p.lat]));
      map.fitBounds(bounds,{padding:42,maxZoom:15});
      element.dataset.mapReady='true';
    });
    map.on('error',event=>{if(event?.error&&!handle.cancelled)onTileError(event.error);});
    handle.remove=()=>{handle.cancelled=true;map.remove();handle.map=null;};
  }
  window.renderDeliveryMap = (element, route, onTileError = () => {}) => {
    element.hidden=false;
    delete element.dataset.mapReady;
    const points=routePoints(route);
    const handle={map:null,cancelled:false,stop(){this.cancelled=true;},remove(){this.cancelled=true;if(this.map){if(this.map.setMap)this.map.setMap(null);else this.map.remove?.();this.map=null;}}};
    const renderGoogle=maps=>{
      if(handle.cancelled)return;
      const map=new maps.Map(element,{center:points.pickup,zoom:12,mapTypeControl:false,streetViewControl:false,fullscreenControl:false,zoomControl:true,gestureHandling:'greedy',backgroundColor:'#e4e9ed'});
      handle.map=map;
      new maps.Marker({map,position:points.pickup,title:'Pickup',label:{text:'P',color:'#fff',fontWeight:'800'}});
      new maps.Marker({map,position:points.dropoff,title:'Drop-off',label:{text:'D',color:'#fff',fontWeight:'800'}});
      const path=points.path.map(p=>({lat:p.lat,lng:p.lng}));
      new maps.Polyline({map,path,geodesic:false,strokeColor:'#176b52',strokeOpacity:.95,strokeWeight:5});
      const bounds=new maps.LatLngBounds();
      path.forEach(p=>bounds.extend(p));
      map.fitBounds(bounds,36);
      maps.event.addListenerOnce(map,'tilesloaded',()=>{if(!handle.cancelled)element.dataset.mapReady='true';});
      setTimeout(()=>{if(!handle.cancelled&&!element.dataset.mapReady)onTileError(new Error('Map tiles are taking longer than expected.'));},12000);
      handle.remove=()=>{handle.cancelled=true;maps.event.clearInstanceListeners(map);maps.event.clearInstanceListeners(map);handle.map=null;};
    };
    loadGoogleMaps().then(renderGoogle).catch(error=>{if(!handle.cancelled)onTileError(error);});
    return handle;
  };
})();