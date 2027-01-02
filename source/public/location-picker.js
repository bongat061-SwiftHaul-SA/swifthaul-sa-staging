(() => {
  const form = document.getElementById('booking-form');
  const pickup = document.getElementById('custPickup');
  const dropoff = document.getElementById('custDropoff');
  if (!form || !pickup || !dropoff || document.getElementById('delivery-map-stage')) return;
  const workspace = document.getElementById('workspace');

  const style = document.createElement('style');
  style.textContent = [
    '#delivery-map-stage{position:relative;height:clamp(590px,76vh,760px);min-height:590px;margin:-28px -28px 26px;overflow:hidden;background:#e9eee9;isolation:isolate}',
    '#global-location-map{position:absolute;inset:0;width:100%;height:100%;background:#e9eee9}',
    '#global-location-map .leaflet-control-attribution{font-size:9px;background:#ffffffd9}',
    '.swift-location-sheet{position:absolute;z-index:700;left:18px;right:18px;bottom:18px;max-height:68%;overflow-y:auto;overscroll-behavior:contain;padding:20px;background:#fff;border:1px solid #d9e1d9;border-radius:16px;box-shadow:0 14px 42px #102c2533}',
    '.swift-sheet-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px}',
    '.swift-sheet-head h3{font-size:16px;line-height:1.3;margin:0;color:#17352e}',
    '.swift-sheet-head p{margin:4px 0 0;font-size:10px;color:#61776f}',
    '.swift-route-steps{display:flex;align-items:center;gap:8px;color:#61776f;font-size:10px;font-weight:800;letter-spacing:.7px;text-transform:uppercase}',
    '.swift-route-steps .step-dot{width:9px;height:9px;border-radius:50%;background:#21664e;display:inline-block}',
    '.swift-route-steps .step-dot.drop{background:#2475c7}',
    '.swift-route-steps .step-line{width:22px;height:2px;background:#9caaa0}',
    '.swift-location-fields{display:grid;grid-template-columns:1fr 1fr;gap:12px}',
    '.swift-location-fields .field{margin:0;min-width:0}',
    '.swift-location-fields .field label{font-size:10px;font-weight:800;color:#526d5d}',
    '.swift-location-fields input{padding:12px 13px;font-size:12px;margin-top:6px}',
    '.swift-location-fields .address-suggestions{z-index:1300}',
    ' .swift-pin-button{display:none!important}',
    '.swift-pin-button[aria-pressed=true]{background:#e7f1e5!important;border-color:#8eb59a!important}',
    '.swift-sheet-tools{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-top:12px}',
    '.swift-sheet-tools button{padding:9px 12px;font-size:10px}',
    '.swift-sheet-tools .swift-current{background:#173d31;color:#fff;border-color:#173d31}',
    '.swift-pin-meta{display:flex;align-items:center;gap:8px;min-width:0;margin-top:12px;padding:9px 11px;border-radius:9px;background:#f3f6f1;color:#526d5d;font-size:10px}',
    '.swift-pin-meta strong{color:#17352e;font:700 11px ui-monospace,monospace;overflow-wrap:anywhere}',
    '#loc-status{font-size:10px;line-height:1.5;color:#61776f;margin:8px 0 0;min-height:15px}',
    '.swift-sheet-quote{margin-top:12px}',
    '.swift-sheet-quote #calculate-route{width:100%;padding:13px;background:#21664e;color:#fff;border-color:#21664e}',
    '.swift-sheet-quote #quote-result{margin:12px 0 0;padding:12px 0 0;border-top:1px solid #e1e8df}',
    '.swift-sheet-quote #quote-result h3{margin:0 0 8px}',
    '.swift-sheet-quote #quote-map{height:170px}',
    '.swift-map-marker{width:34px;height:34px;border:3px solid #fff;border-radius:50% 50% 50% 8px;transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;box-shadow:0 3px 12px #17352e55}',
    '.swift-map-marker span{transform:rotate(45deg);font-size:16px;font-weight:900;color:#fff;line-height:1}',
    '.swift-map-marker.pickup{background:#21664e}',
    '.swift-map-marker.dropoff{background:#2475c7}',
    '@media(max-width:650px){#delivery-map-stage{height:min(82svh,790px);min-height:650px;margin:-22px -22px 22px}.swift-location-sheet{left:10px;right:10px;bottom:10px;max-height:72%;padding:15px;border-radius:16px}.swift-location-fields{grid-template-columns:1fr;gap:9px}.swift-location-fields .field input{padding:11px}.swift-sheet-head h3{font-size:15px}.swift-sheet-tools{margin-top:9px}.swift-sheet-quote #quote-result{font-size:11px}}',
    '#delivery-map-stage{height:clamp(650px,82vh,900px);min-height:650px;margin:-30px -30px 28px;border-radius:0 0 22px 22px;background:#e8eeea;box-shadow:0 12px 30px #12251d18}',
    '#global-location-map{background:#e9efec}',
    '#global-location-map .leaflet-tile-pane{filter:saturate(.78) brightness(1.035)}',
    '#global-location-map .leaflet-control-zoom{margin:18px;border:0;border-radius:13px;overflow:hidden;box-shadow:0 4px 16px #102c2524}',
    '#global-location-map .leaflet-control-zoom a{width:42px;height:42px;line-height:42px;border:0;color:#142d23;font-size:20px}',
    '.swift-location-sheet{left:16px;right:16px;bottom:16px;max-height:56%;padding:20px 22px;border:1px solid #e7ece8;border-radius:24px;box-shadow:0 18px 55px #102c2530}',
    '.swift-sheet-head{align-items:flex-start;margin-bottom:16px}',
    '.swift-sheet-head h3{font-size:18px;font-weight:850;letter-spacing:-.6px;color:#14231e}',
    '.swift-sheet-head p{font-size:11px;color:#77837d}',
    '.swift-route-steps{padding:8px 11px;border-radius:999px;background:#f1f5f2;font-size:9px;white-space:nowrap}',
    '.swift-location-fields{grid-template-columns:1fr;gap:8px}',
    '.swift-location-fields .field{position:relative;padding-left:22px}',
    '.swift-location-fields .field:before{content:"";position:absolute;left:3px;top:17px;width:10px;height:10px;border-radius:50%;background:#176b52;box-shadow:0 0 0 4px #e5f1ea}',
    '.swift-location-fields .field:nth-child(2):before{border-radius:3px;background:#2675c8;box-shadow:0 0 0 4px #e7f0fa}',
    '.swift-location-fields .field label{font-size:9px;letter-spacing:.8px;text-transform:uppercase;color:#77837d}',
    '.swift-location-fields input{height:43px;min-height:43px;margin-top:4px;padding:10px 13px;border-radius:11px;background:#f8faf8;font-size:12px}',
    '.swift-pin-button{margin:4px 0 0!important;padding:5px 8px!important;border-radius:8px!important;font-size:9px!important}',
    '.swift-sheet-tools{justify-content:flex-start;margin-top:10px}',
    '.swift-sheet-tools button{min-height:36px;padding:8px 11px;border-radius:10px;font-size:10px}',
    '.swift-sheet-tools .swift-current{background:#142d23;border-color:#142d23}',
    '.swift-pin-meta{margin-top:9px;border-radius:10px;background:#f5f7f5}',
    '#loc-status{font-size:10px}',
    '.swift-sheet-quote{margin-top:10px}',
    '.swift-sheet-quote #calculate-route{min-height:48px;border-radius:13px;background:#142d23;border-color:#142d23;font-size:12px;font-weight:800}',
    '.swift-sheet-quote #quote-result{padding-top:12px}',
    '.swift-sheet-quote #quote-map{height:190px;border-radius:14px}',
    '.swift-map-marker{width:38px;height:38px;border-radius:50% 50% 50% 8px}',
    '.swift-map-marker span{font-size:15px}',
    '@media(max-width:650px){#delivery-map-stage{height:78svh;min-height:650px;margin:-22px -18px 22px;border-radius:0 0 20px 20px}.swift-location-sheet{left:10px;right:10px;bottom:10px;max-height:58%;padding:15px 16px;border-radius:21px}.swift-sheet-head{gap:8px}.swift-sheet-head h3{font-size:15px}.swift-route-steps{gap:5px;padding:7px 8px;font-size:8px}.swift-location-fields{gap:6px}.swift-location-fields input{height:40px;min-height:40px}.swift-sheet-tools{gap:6px}.swift-sheet-tools button{padding:7px 9px;font-size:9px}.swift-pin-meta{margin-top:7px}.swift-sheet-quote #quote-result{font-size:10px}}',
  ].join('\n');
  style.textContent += [
    '#delivery-map-stage{height:clamp(390px,58svh,540px)!important;min-height:360px!important;max-height:62vh!important;margin:0 0 22px!important;border:1px solid #dfe7e1!important;border-radius:18px!important;background:#e9eef0!important;box-shadow:0 8px 26px #14231e12!important}',
    '#global-location-map{background:#e9eef0!important}',
    '#global-location-map .maplibregl-canvas{outline:0!important}',
    '#global-location-map .maplibregl-ctrl-top-right{top:12px!important;right:12px!important}',
    '#global-location-map .maplibregl-ctrl-group{border:0!important;border-radius:12px!important;overflow:hidden!important;box-shadow:0 3px 12px #15231e25!important}',
    '#global-location-map .maplibregl-ctrl-group button{width:38px!important;height:38px!important}',
    '.swift-location-sheet{left:12px!important;right:12px!important;bottom:12px!important;max-height:72%!important;overflow-y:auto!important;padding:15px 16px 14px!important;border:1px solid #e5ebe7!important;border-radius:18px!important;box-shadow:0 10px 32px #12251d28!important;background:#fff!important}',
    '.swift-sheet-head{margin-bottom:10px!important;align-items:center!important}',
    '.swift-sheet-head h3{font-size:16px!important;letter-spacing:-.35px!important;color:#17241f!important}',
    '.swift-sheet-head p{font-size:10px!important;color:#78847e!important}',
    '.swift-route-steps{background:#f2f5f3!important;border-radius:999px!important;padding:6px 9px!important;font-size:8px!important}',
    '.swift-location-fields{display:grid!important;grid-template-columns:1fr!important;gap:6px!important}',
    '.swift-location-fields .field{padding-left:19px!important}',
    '.swift-location-fields .field:before{left:2px!important;top:15px!important;width:8px!important;height:8px!important}',
    '.swift-location-fields input{height:40px!important;min-height:40px!important;border:1px solid #e5eae7!important;border-radius:10px!important;background:#f8faf9!important;font-size:12px!important}',
    '.swift-pin-button{margin-top:2px!important;padding:4px 7px!important;font-size:9px!important}',
    '.swift-sheet-tools{margin-top:7px!important;gap:6px!important}',
    '.swift-sheet-tools button{min-height:32px!important;border-radius:9px!important;font-size:9px!important}',
    '.swift-pin-meta{display:flex!important;flex-wrap:wrap!important;gap:5px 8px!important;margin-top:7px!important;padding:7px 9px!important;border-radius:9px!important;background:#f5f7f6!important}',
    '.swift-pin-meta strong{font-size:9px!important}',
    '#loc-status{font-size:9px!important;line-height:1.4!important;margin-top:5px!important}',
    '.swift-location-sheet .parcel-fields{margin:8px 0!important;padding:10px!important;border-radius:11px!important}',
    '.swift-more-options{margin:7px 0!important;border-radius:10px!important}',
    '.swift-more-options>summary{padding:9px 11px!important;font-size:10px!important}',
    '.swift-sheet-quote{margin-top:8px!important}',
    '.swift-sheet-quote #calculate-route{min-height:42px!important;border-radius:10px!important;font-size:11px!important;font-weight:850!important;background:#142d23!important}',
    '.swift-sheet-quote #quote-result{padding:10px!important;border-radius:11px!important;background:#f6f8f7!important}',
    '.swift-sheet-quote #quote-map{height:140px!important;border-radius:10px!important}',
    '.swift-booking-actions{position:sticky!important;bottom:-14px!important;z-index:5!important;margin:9px -16px -14px!important;padding:9px 16px 11px!important;background:#fff!important;border-top:1px solid #e9eeeb!important;box-shadow:0 -7px 16px #fff!important}',
    '.swift-booking-actions #submit{min-height:46px!important;border-radius:11px!important;background:#142d23!important;font-size:12px!important}',
    '@media(max-width:650px){#delivery-map-stage{height:clamp(390px,55svh,520px)!important;min-height:360px!important;max-height:62svh!important;margin:0 -4px 16px!important;border-radius:15px!important}.swift-location-sheet{left:8px!important;right:8px!important;bottom:8px!important;max-height:76%!important;padding:11px 12px 10px!important;border-radius:15px!important}.swift-sheet-head h3{font-size:14px!important}.swift-sheet-head p{font-size:9px!important}.swift-route-steps{gap:5px!important;padding:5px 7px!important;font-size:7px!important}.swift-location-fields{gap:4px!important}.swift-location-fields input{height:37px!important;min-height:37px!important;font-size:11px!important}.swift-sheet-tools{gap:5px!important}.swift-sheet-tools button{min-height:29px!important;padding:5px 7px!important;font-size:8px!important}.swift-pin-meta{font-size:8px!important}.swift-sheet-quote #quote-map{height:110px!important}.swift-booking-actions{margin:8px -12px -10px!important;padding:8px 12px 10px!important}}'
  ].join('\n');
  style.textContent += '\n.swift-google-check{display:none!important}.swift-pin-button,.swift-pin-meta{display:none!important}.swift-sheet-tools,#loc-status,#loc-current,#loc-open{display:flex!important}.swift-geocoder-credit{display:none!important}#loc-continue-booking{display:none!important}';
  document.head.append(style);

  const pickupWrap = pickup.closest('.field');
  const dropoffWrap = dropoff.closest('.field');
  if (!pickupWrap || !dropoffWrap) return;

  const stage = document.createElement('section');
  stage.id = 'delivery-map-stage';
  stage.setAttribute('aria-label', 'Interactive pickup and drop-off location map');
  stage.innerHTML = '<div id="global-location-map" role="application" aria-label="Interactive map. Tap to place the active pickup or drop-off pin."></div>' +
    '<section class="swift-location-sheet" aria-label="Pickup and drop-off details">' +
    '<div class="swift-sheet-head"><div><h3>Where should we collect and deliver?</h3><p>Enter an address, then tap the map or drag its pin to the exact entrance.</p></div>' +
    '<div class="swift-route-steps" aria-label="Pickup to drop-off"><span class="step-dot"></span><span>Pickup</span><span class="step-line"></span><span class="step-dot drop"></span><span>Drop-off</span></div></div>' +
    '<div class="swift-location-fields"></div>' +
    '<div class="swift-sheet-tools"><button type="button" id="loc-current" class="swift-current">◎ Use my location</button><button type="button" id="loc-open">Re-centre map</button><button type="button" id="loc-google-pickup" class="swift-google-check">Verify pickup in Google Maps ↗</button><button type="button" id="loc-google-dropoff" class="swift-google-check">Verify drop-off in Google Maps ↗</button></div>' +
    '<div class="swift-pin-meta" aria-hidden="true"><strong id="loc-coordinates"></strong><strong id="loc-plus-code"></strong></div>' +
    '<p id="loc-status" role="status" aria-live="polite">Choose your pickup and drop-off addresses. Tap the map or move a pin to confirm the exact entrance.</p>' +
    '<p class="swift-geocoder-credit">Address data © OpenStreetMap contributors · Nominatim</p>' +
    '<button type="button" id="loc-continue-booking" class="swift-continue-booking" hidden>Continue to Book a delivery →</button>' +
    '<div class="swift-sheet-quote"></div></section>';
  form.insertBefore(stage, pickupWrap);
  const fields = stage.querySelector('.swift-location-fields');
  fields.append(pickupWrap, dropoffWrap);

  const calculate = document.getElementById('calculate-route');
  const quote = document.getElementById('quote-result');
  const sheet = stage.querySelector('.swift-location-sheet');
  const quoteArea = stage.querySelector('.swift-sheet-quote');
  const recipientWrap = document.getElementById('custRecip')?.closest('.field');
  if (recipientWrap) fields.append(recipientWrap);

  const parcelFields = form.querySelector('.parcel-fields');
  if (parcelFields) sheet.insertBefore(parcelFields, quoteArea);

  const quoteStatus = document.getElementById('quote-status');
  if (quoteStatus) quoteArea.append(quoteStatus);
  if (calculate) quoteArea.append(calculate);
  if (quote) quoteArea.append(quote);

  const bookingActions = document.createElement('div');
  bookingActions.className = 'swift-booking-actions';
  const submitButton = document.getElementById('submit');
  const bookingMessage = document.getElementById('message');
  if (submitButton) bookingActions.append(submitButton);
  if (bookingMessage) bookingActions.append(bookingMessage);
  quoteArea.append(bookingActions);

  const $ = id => document.getElementById(id);
  function hiddenField(name){let field=form.querySelector('[name="'+name+'"]');if(!field){field=document.createElement('input');field.type='hidden';field.name=name;form.append(field);}return field;}
  function geohash(lat,lng,precision=9){const alphabet='0123456789bcdefghjkmnpqrstuvwxyz';let latR=[-90,90],lngR=[-180,180],even=true,bits=0,ch=0,out='';while(out.length<precision){const range=even?lngR:latR,mid=(range[0]+range[1])/2;ch<<=1;if((even?lng:lat)>=mid){ch|=1;range[0]=mid;}else range[1]=mid;even=!even;if(++bits===5){out+=alphabet[ch];bits=0;ch=0;}}return out;}
  const state = { pickup: null, dropoff: null };
  let lastConfirmedLocations = '';
  let map = null;
  let googleMap = null;
  let googleMapLoading = null;
  let googleRoute = null;
  let nearbyDriverMarkers = [];
  const googleMapsApiKey = String(window.SWIFTHAUL_GOOGLE_MAPS_API_KEY || '').trim();
  const googleMapId = String(window.SWIFTHAUL_GOOGLE_MAP_ID || '').trim();
  const hasMap = () => Boolean(map || googleMap);
  let activeField = pickup;
  let routeLine = false;
  let mapLoaded = false;
  const routeData = {type:'Feature',properties:{},geometry:{type:'LineString',coordinates:[]}};
  // Use a direct CARTO Voyager raster source: this avoids waiting on the
  // remote vector-style JSON, sprite and glyph requests on slower Android links.
  const rasterStyle = tiles => ({
    version:8,
    sources:{base:{type:'raster',tiles:[tiles],tileSize:256,attribution:'&copy; OpenStreetMap contributors &copy; CARTO'}},
    layers:[{id:'base-raster',type:'raster',source:'base'}]
  });
  const mapStyle = rasterStyle('https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}.png');
  const cameraMove = (center, zoom=14) => {
    if (googleMap) { googleMap.panTo({lat:center[1],lng:center[0]}); googleMap.setZoom(zoom); }
    else if (map) map.flyTo({center,zoom,duration:350});
  };
  const resizeMap = () => {
    if (map) map.resize();
    if (googleMap && window.google?.maps?.event) window.google.maps.event.trigger(googleMap,'resize');
  };
  function loadGoogleMaps() {
    const shared = window.SwiftHaulGoogleMaps?.load;
    if (typeof shared !== 'function') return Promise.reject(new Error('The shared Google Maps loader is unavailable.'));
    return shared().then(async maps => {
      if (typeof maps.importLibrary === 'function') await maps.importLibrary('places');
      return maps;
    });
  }
  function ensureMap() {
    if (hasMap() || googleMapLoading) return;
    if (googleMapsApiKey) {
      $('loc-status').textContent='Loading Google Maps…';
      googleMapLoading=loadGoogleMaps().then(()=>{
        googleMap=new google.maps.Map($('global-location-map'),{
          center:{lat:-26.32516865200042,lng:28.195352552065742},zoom:13.5,mapTypeId:'roadmap',backgroundColor:'#17212b',styles:window.SwiftHaulGoogleMaps?.darkStyles||[],
          mapTypeControl:false,streetViewControl:false,fullscreenControl:true,clickableIcons:false,
          gestureHandling:'greedy',controlSize:32
        });
        mapLoaded=true;
        google.maps.event.addListener(googleMap,'click',event=>{
          const lat=Number(event.latLng.lat()),lng=Number(event.latLng.lng());
          const input=activeField||pickup;
          saveLocation(input,lat,lng,'Pin placed. Looking up the nearest street address…');
          reverseLabel(input,lat,lng);
        });
      // Address markers are read-only; the selected dropdown result controls their position.
        for(const key of ['pickup','dropoff']) if(state[key]) placeMarker(key,state[key].lat,state[key].lng);
        fitLocations();resizeMap();
        $('loc-status').textContent='Map ready. Choose an address, then adjust its pin directly on the map if needed.';
      }).catch(error=>{
        $('loc-status').textContent='Google Maps is unavailable. Loading the backup map…';
        ensureMapLibre();
      }).finally(()=>{googleMapLoading=null;});
      return;
    }
    if (window.maplibregl) { $('loc-status').textContent='Loading the backup map…'; ensureMapLibre(); }
    else $('loc-status').textContent='Map services are unavailable. You can still search and enter addresses; please retry when connected.';
  }
  const clearRoute = () => {
    if(googleRoute) googleRoute.setPath([]);
    if(map && mapLoaded && map.getSource('customer-route')) map.getSource('customer-route').setData({type:'Feature',properties:{},geometry:{type:'LineString',coordinates:[]}});
    routeLine = false;
  };
  const routeStyle = () => {
    if(!map || !mapLoaded || map.getSource('customer-route')) return;
    map.addSource('customer-route',{type:'geojson',data:routeData});
    map.addLayer({id:'customer-route-shadow',type:'line',source:'customer-route',paint:{'line-color':'#102b20','line-width':12,'line-opacity':.18,'line-cap':'round','line-join':'round'}});
    map.addLayer({id:'customer-route-casing',type:'line',source:'customer-route',paint:{'line-color':'#fff','line-width':9,'line-opacity':.96,'line-cap':'round','line-join':'round'}});
    map.addLayer({id:'customer-route-line',type:'line',source:'customer-route',paint:{'line-color':'#176b52','line-width':5,'line-opacity':1,'line-cap':'round','line-join':'round'}});
    if(routeData.geometry.coordinates.length) map.getSource('customer-route').setData(routeData);
  };
  const markerNode = key => {
    const node=document.createElement('div');
    node.className='swift-map-marker '+key;
    node.style.cssText='width:38px;height:38px;border:3px solid #fff;border-radius:50% 50% 50% 8px;transform:rotate(-45deg);display:flex;align-items:center;justify-content:center;box-shadow:0 3px 12px #17352e55;background:'+(key==='pickup'?'#21664e':'#2475c7')+';color:#fff;font-size:15px;font-weight:900';
    const label=document.createElement('span');label.textContent=key==='pickup'?'P':'D';label.style.transform='rotate(45deg)';node.append(label);
    return node;
  };
  function ensureMapLibre() {
    if(map || !window.maplibregl) return;
    map=new maplibregl.Map({container:'global-location-map',style:mapStyle,center:[28.195352552065742,-26.32516865200042],zoom:13.5,attributionControl:true,dragRotate:false,pitchWithRotate:false,maxPitch:0});
    map.addControl(new maplibregl.NavigationControl({showCompass:false}),'top-right');
    let fallbackUsed=false;
    let tileWatchdog;
    const armWatchdog=()=>{
      clearTimeout(tileWatchdog);
      tileWatchdog=setTimeout(()=>{
        if(!map || fallbackUsed) {
          $('loc-status').textContent='The map tiles are taking too long to load. Address search and pin confirmation are still available; try again when your connection is stable.';
          return;
        }
        fallbackUsed=true;
        mapLoaded=false;
        $('loc-status').textContent='Switching to the lightweight OpenStreetMap map because the detailed map is slow…';
        map.setStyle(rasterStyle('https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}.png'));
        armWatchdog();
      },10000);
    };
    map.on('click',event=>{
      const lat=Number(event.lngLat.lat),lng=Number(event.lngLat.lng);
      const input=activeField||pickup;
      saveLocation(input,lat,lng,'Pin placed. Looking up the nearest street address…');
      reverseLabel(input,lat,lng);
    });
    map.on('style.load',()=>{
      mapLoaded=true;
      routeStyle();
      for(const key of ['pickup','dropoff']) if(state[key]) placeMarker(key,state[key].lat,state[key].lng);
      fitLocations();
      requestAnimationFrame(()=>map&&map.resize());
    });
    map.on('idle',()=>clearTimeout(tileWatchdog));
    map.on('error',event=>{
      if(event?.error) $('loc-status').textContent='Some map tiles could not load. The address fields and pin confirmation remain available.';
    });
    armWatchdog();
      // Address markers are read-only; the selected dropdown result controls their position.
    requestAnimationFrame(()=>map&&map.resize());
  }
  function placeMarker(key,lat,lng) {
    if(!hasMap() || !mapLoaded) return;
    const input=key==='pickup'?pickup:dropoff;
    const addressLabel=input.value.trim() || (key==='pickup'?'Pickup location':'Drop-off location');
    if(googleMap){
      if(state[key].marker?.__swiftGoogleMarker){state[key].marker.setPosition({lat,lng});state[key].marker.setTitle(addressLabel);return;}
      const marker=new google.maps.Marker({map:googleMap,position:{lat,lng},draggable:true,title:addressLabel,label:{text:key==='pickup'?'P':'D',color:'#ffffff',fontWeight:'800'}});
      marker.__swiftGoogleMarker=true;
      marker.addListener('dragend',event=>{const point=event.latLng;const nextLat=point.lat(),nextLng=point.lng();saveLocation(input,nextLat,nextLng,'Pin moved. Updating the address…');reverseLabel(input,nextLat,nextLng);});
      state[key].marker=marker;return;
    }
    if(state[key].marker){state[key].marker.setLngLat([lng,lat]);state[key].marker.setPopup(new maplibregl.Popup({offset:24}).setText(addressLabel));return;}
    const marker=new maplibregl.Marker({element:markerNode(key),draggable:true,anchor:'bottom'})
      .setLngLat([lng,lat]).setPopup(new maplibregl.Popup({offset:24}).setText(addressLabel)).addTo(map);
    marker.on('dragend',()=>{const point=marker.getLngLat();saveLocation(input,point.lat,point.lng,'Pin moved. Updating the address…');reverseLabel(input,point.lat,point.lng);});
    state[key].marker=marker;
  }
  function removeMarker(marker){if(!marker)return;if(marker.__swiftGoogleMarker)marker.setMap(null);else marker.remove();}
  function fitLocations() {
    if(!hasMap()) return;
    const points=['pickup','dropoff'].filter(key=>state[key]).map(key=>[state[key].lng,state[key].lat]);
    if(googleMap){
      if(points.length===2){const bounds=new google.maps.LatLngBounds();points.forEach(([lng,lat])=>bounds.extend({lat,lng}));googleMap.fitBounds(bounds,{top:38,bottom:230,left:38,right:38});if(googleRoute)googleRoute.setPath([]);}
      else if(points.length===1){cameraMove(points[0],16);if(googleRoute)googleRoute.setPath([]);}
      return;
    }
    if(points.length===2) {
      map.fitBounds([[Math.min(points[0][0],points[1][0]),Math.min(points[0][1],points[1][1])],[Math.max(points[0][0],points[1][0]),Math.max(points[0][1],points[1][1])]],{padding:{top:38,bottom:230,left:38,right:38},maxZoom:17,duration:350});
      clearRoute();
    } else if(points.length===1) {
      cameraMove(points[0],16);clearRoute();
    }
  }
  window.swiftHaulSetRoadRoute = route => {
    ensureMap();
    if(!hasMap() || !route?.coordinates?.length) return false;
    routeData.geometry.coordinates=route.coordinates.map(([longitude,latitude])=>[longitude,latitude]);
    if(googleMap){
      const path=routeData.geometry.coordinates.map(([lng,lat])=>({lat,lng}));
      if(!googleRoute)googleRoute=new google.maps.Polyline({map:googleMap,geodesic:true,strokeColor:'#176b52',strokeOpacity:0.95,strokeWeight:5});
      googleRoute.setPath(path);const bounds=new google.maps.LatLngBounds();path.forEach(point=>bounds.extend(point));googleMap.fitBounds(bounds,{top:38,bottom:230,left:38,right:38});
      $('loc-status').textContent='Mapped road route loaded for the selected addresses.';return true;
    }
    routeLine=true;
    if(mapLoaded){routeStyle();map.getSource('customer-route').setData(routeData);}
    const coords=routeData.geometry.coordinates;
    const lngs=coords.map(p=>p[0]),lats=coords.map(p=>p[1]);
    map.fitBounds([[Math.min(...lngs),Math.min(...lats)],[Math.max(...lngs),Math.max(...lats)]],{padding:{top:38,bottom:230,left:38,right:38},maxZoom:17,duration:450});
    $('loc-status').textContent='Mapped road route loaded for the selected addresses.';
    return true;
  };

  function updateContinueButton() {
    const button = $('loc-continue-booking');
    if (!button) return;
    const pickupCode = hiddenField('pickup_plus_code').value;
    const dropoffCode = hiddenField('dropoff_plus_code').value;
    button.hidden = !(state.pickup && state.dropoff && pickupCode && dropoffCode);
  }
  $('loc-continue-booking')?.addEventListener('click', () => {
    updateContinueButton();
    if ($('loc-continue-booking').hidden) {
      $('loc-status').textContent = 'Select both pickup and drop-off addresses before continuing.';
      return;
    }
    document.dispatchEvent(new CustomEvent('swift-haul:locations-confirmed'));
  });

  // Keep Plus Code generation reliable even when the optional CDN library is blocked
  // by a mobile browser, content blocker, or slow connection. This implements the
  // standard 10-character Open Location Code pair encoding as a local fallback.
  function encodePlusCode(lat, lng, codeLength = 10) {
    const library = window.OpenLocationCode;
    if (library && typeof library.encode === 'function') {
      try { return library.encode(lat, lng, codeLength); } catch { /* use local encoder */ }
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90) return '';
    const alphabet = '23456789CFGHJMPQRVWX';
    let latitude = Math.min(180 - Number.EPSILON * 180, Math.max(0, lat + 90));
    let longitude = ((lng + 180) % 360 + 360) % 360;
    let resolution = 20;
    let code = '';
    const pairs = Math.max(1, Math.min(5, Math.floor(codeLength / 2)));
    for (let i = 0; i < pairs; i += 1) {
      const latDigit = Math.min(19, Math.floor(latitude / resolution));
      const lngDigit = Math.min(19, Math.floor(longitude / resolution));
      code += alphabet[latDigit] + alphabet[lngDigit];
      latitude -= latDigit * resolution;
      longitude -= lngDigit * resolution;
      resolution /= 20;
    }
    if (code.length < 8) code = code.padEnd(8, '0');
    return code.length > 8 ? code.slice(0, 8) + '+' + code.slice(8) : code.slice(0, 8) + '+';
  }

  function saveLocation(input, lat, lng, message) {
    if(!Number.isFinite(lat)||!Number.isFinite(lng)) return;
    const key=input.name==='pickup'?'pickup':'dropoff';
    state[key]={...state[key],lat,lng};
    const plusCode=encodePlusCode(lat,lng,10);
    Object.entries({latitude:lat,longitude:lng,plus_code:plusCode,geohash:geohash(lat,lng)}).forEach(([suffix,value])=>{hiddenField(key+'_'+suffix).value=String(value);});
    activeField=input;
    $('loc-status').textContent=message||(key==='pickup'?'Pickup pin saved.':'Drop-off pin saved.');
    if(hasMap()){placeMarker(key,lat,lng);fitLocations();}
    updateContinueButton();
    const complete = state.pickup && state.dropoff && pickup.value.trim() && dropoff.value.trim();
    const signature = complete ? [state.pickup.lat,state.pickup.lng,state.dropoff.lat,state.dropoff.lng].map(value=>Number(value).toFixed(6)).join('|') : '';
    if (complete && signature !== lastConfirmedLocations) {
      lastConfirmedLocations = signature;
      document.dispatchEvent(new CustomEvent('swift-haul:locations-confirmed', { detail: { pickup: { latitude: state.pickup.lat, longitude: state.pickup.lng }, dropoff: { latitude: state.dropoff.lat, longitude: state.dropoff.lng } } }));
    }
  }

  const reverseLookupSequence = new WeakMap();
  function distanceMetres(lat1,lon1,lat2,lon2){
    const rad=value=>value*Math.PI/180;
    const dLat=rad(lat2-lat1),dLon=rad(lon2-lon1);
    const a=Math.sin(dLat/2)**2+Math.cos(rad(lat1))*Math.cos(rad(lat2))*Math.sin(dLon/2)**2;
    return 6371000*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
  }
  async function reverseLabel(input,lat,lng){
    const original=input.value.trim();
    const requestId=(reverseLookupSequence.get(input)||0)+1;
    reverseLookupSequence.set(input,requestId);
    try{
      const url='https://nominatim.openstreetmap.org/reverse?'+new URLSearchParams({format:'jsonv2',addressdetails:'1',lat:String(lat),lon:String(lng),zoom:'18','accept-language':'en'});
      const response=await (window.swiftHaulNominatimFetch ? window.swiftHaulNominatimFetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(9000)}) : fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(9000)}));
      if(!response.ok)throw new Error('Nominatim reverse lookup unavailable');
      const result=await response.json(),p=result?.address||{};
      const coords=[Number(result?.lon),Number(result?.lat)];
      if(reverseLookupSequence.get(input)!==requestId||input.value.trim()!==original)return;
      if(!Array.isArray(coords)||coords.length<2||!Number.isFinite(Number(coords[0]))||!Number.isFinite(Number(coords[1]))){
        $('loc-status').textContent='No reliable street address was found. Your pin is saved; please enter a street address or nearby landmark if known.';
        return;
      }
      const distance=Math.round(distanceMetres(lat,lng,Number(coords[1]),Number(coords[0])));
      const street=[p.house_number,p.road||p.pedestrian||p.footway].filter(Boolean).join(' ');
      const locality=[p.neighbourhood,p.suburb,p.city_district,p.city||p.town||p.village,p.county,p.state,p.postcode].filter(Boolean);
      const label=[street||result?.name||result?.display_name,...locality].filter(Boolean).join(', ');
      if(!label||distance>250){
        $('loc-status').textContent=distance>250
          ? 'Nearest mapped feature is '+distance+' m from this pin. It is not safe to treat it as this property address. Your pin is saved.'
          : 'No reliable street address was found. Your pin is saved; enter a street address or nearby landmark if known.';
        return;
      }
      if(distance>35){
        $('loc-status').textContent='Nearest mapped address: '+label+' ('+distance+' m away). This is only a nearby match, not a verified property address. Keep or edit the typed address and confirm the exact entrance using the pin.';
        return;
      }
      input.dataset.justSelected='true';
      input.value=label;
      input.dispatchEvent(new Event('input',{bubbles:true}));
      queueMicrotask(()=>{input.dataset.justSelected='false';});
      saveLocation(input,lat,lng,'Close mapped address match ('+distance+' m). The pin coordinates remain the delivery location; verify the gate or entrance.');
    }catch{
      if(reverseLookupSequence.get(input)===requestId&&input.value.trim()===original){
        $('loc-status').textContent='Address lookup is unavailable. Your exact pin and Plus Code are saved; please enter a street address or landmark if known.';
      }
    }
  }
  window.swiftHaulGetMapCenter = () => googleMap ? (()=>{const c=googleMap.getCenter();return c?{lng:c.lng(),lat:c.lat()}:null;})() : map ? map.getCenter() : null;
  window.swiftHaulShowAddressOnMap = (input, lat, lng) => {
    activeField = input;
    ensureMap();
    if (!hasMap()) return;
    saveLocation(input, Number(lat), Number(lng), 'Address suggestion selected. The map is centred on its mapped point; adjust to the exact gate or entrance.');
    cameraMove([Number(lng),Number(lat)],18);
    resizeMap();
  };
  window.swiftHaulShowNearbyDrivers = drivers => {
    const clear = () => {
      nearbyDriverMarkers.forEach(marker => marker?.setMap ? marker.setMap(null) : marker?.remove?.());
      nearbyDriverMarkers = [];
    };
    const draw = () => {
      clear();
      const list = Array.isArray(drivers) ? drivers : [];
      for (const driver of list) {
        const lat = Number(driver.latitude), lng = Number(driver.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const label = driver.vehicle === 'motorbike' ? '🏍️' : driver.vehicle === 'closed_truck' ? '🚚' : '🚗';
        if (googleMap) {
          nearbyDriverMarkers.push(new google.maps.Marker({
            map: googleMap, position: {lat,lng}, title: 'Nearby available vehicle',
            label: {text: label, fontSize: '17px'}
          }));
        } else if (map && window.maplibregl) {
          const node = document.createElement('div');
          node.textContent = label;
          node.setAttribute('aria-label','Nearby available vehicle');
          node.title = 'Nearby available vehicle';
          node.style.cssText = 'width:30px;height:30px;display:grid;place-items:center;background:#fff;border:1px solid #cbd5ce;border-radius:50%;box-shadow:0 2px 8px #0003;font-size:17px';
          nearbyDriverMarkers.push(new maplibregl.Marker({element:node,anchor:'center'}).setLngLat([lng,lat]).addTo(map));
        }
      }
    };
    ensureMap();
    if (googleMap) draw();
    else if (googleMapLoading) googleMapLoading.then(draw).catch(()=>{});
    else if (mapLoaded) draw();
    else if (map) map.once('load',draw);
  };

  for (const [input, label] of [[pickup, 'pickup'], [dropoff, 'drop-off']]) {
    const key = input.name === 'pickup' ? 'pickup' : 'dropoff';
    input.addEventListener('focus', () => { activeField = input; $('loc-status').textContent='Tap the map to place the '+label+' pin, or choose an address suggestion.'; });
    input.addEventListener('input', () => {
      if (input.dataset.justSelected === 'true') return;
      const previous = state[key];
      if (previous?.marker) removeMarker(previous.marker);
      delete state[key];
      ['latitude','longitude','plus_code','geohash'].forEach(suffix=>{const field=form.querySelector('[name="'+key+'_'+suffix+'"]');if(field)field.value='';});
      updateContinueButton();
      clearRoute();
      const remaining = state.pickup || state.dropoff;
      if (remaining && hasMap()) cameraMove([remaining.lng,remaining.lat],15);
      lastConfirmedLocations = '';
    });
    input.setAttribute('aria-describedby', 'loc-status');
    input.addEventListener('focus', () => {
      activeField = input;
      stage.dataset.activeLocation = label;
      $('loc-status').textContent = 'Tap the map or drag the ' + label + ' pin to adjust this address.';
    });
  }

  function openGoogleMapsFor(key) {
    const point = state[key];
    const address = (key === 'pickup' ? pickup : dropoff).value.trim();
    const query = point && Number.isFinite(point.lat) && Number.isFinite(point.lng)
      ? point.lat + ',' + point.lng
      : address;
    if (!query) {
      $('loc-status').textContent = 'Enter or select the ' + (key === 'pickup' ? 'pickup' : 'drop-off') + ' address first.';
      return;
    }
    const url = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query);
    window.open(url, '_blank', 'noopener,noreferrer');
    $('loc-status').textContent = 'Google Maps opened in a new tab. Return to SwiftHaul to continue your booking.';
  }
  $('loc-google-pickup').addEventListener('click', () => openGoogleMapsFor('pickup'));
  $('loc-google-dropoff').addEventListener('click', () => openGoogleMapsFor('dropoff'));

  $('loc-open').addEventListener('click', () => {
    ensureMap();
    if (!hasMap()) { $('loc-status').textContent = 'Map is still loading. Please try again.'; return; }
    fitLocations();
    if (!state.pickup && !state.dropoff) cameraMove([28.195352552065742,-26.32516865200042],14);
    resizeMap();
  });
  $('loc-current').addEventListener('click', () => {
    if (!navigator.geolocation && !window.SwiftHaulNative?.isNative) { $('loc-status').textContent = 'This device does not support location sharing. You can still place a pin manually.'; return; }
    $('loc-status').textContent = 'Requesting location permission…';
    const options = { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 };
    const request = window.SwiftHaulNative?.isNative
      ? window.SwiftHaulNative.requestLocation(options)
      : new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, options));
    request.then(position => {
      saveLocation(activeField || pickup, position.coords.latitude, position.coords.longitude, 'Your device location is selected. Check the pin before continuing.');
    }).catch(error => {
      $('loc-status').textContent = error.code === 1 ? 'Location permission was denied. You can still place a pin manually.' : (error.message || 'Could not get your location. Place a pin manually instead.');
    });
  });
  const resizeVisibleMap = () => {
    if (!stage.isConnected || stage.getClientRects().length === 0) return;
    ensureMap();
    requestAnimationFrame(resizeMap);
  };
  const mapSizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
    if (stage.getClientRects().length) resizeMap();
  }) : null;
  mapSizeObserver?.observe(stage);
  const revealObserver = new MutationObserver(resizeVisibleMap);
  revealObserver.observe(document.body,{attributes:true,subtree:true,attributeFilter:['hidden','class','style']});
  resizeVisibleMap();
  window.addEventListener('pageshow',resizeVisibleMap);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')resizeVisibleMap();});
})();