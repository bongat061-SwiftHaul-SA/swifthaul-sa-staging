// Single shared Google Maps loader for every SwiftHaul app surface.
(() => {
  const load = () => {
    if (window.google?.maps?.Map) return Promise.resolve(window.google.maps);
    if (window.__swiftHaulGoogleMapsPromise) return window.__swiftHaulGoogleMapsPromise;
    const promise = new Promise((resolve, reject) => {
      const key = String(window.SWIFTHAUL_GOOGLE_MAPS_API_KEY || '').trim();
      if (!key) { reject(new Error('Google Maps key configuration is missing.')); return; }
      const callback = '__swiftHaulTrackingMapsReady';
      let timer;
      const cleanup = () => { if (timer) clearTimeout(timer); try { delete window[callback]; } catch {} };
      timer = setTimeout(() => { cleanup(); reject(new Error('Google Maps loading timed out.')); }, 15000);
      window[callback] = () => {
        cleanup();
        if (window.google?.maps?.Map) resolve(window.google.maps);
        else reject(new Error('Google Maps did not initialise correctly.'));
      };
      const script = document.createElement('script');
      script.async = true;
      script.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(key) + '&callback=' + callback + '&loading=async&v=weekly';
      script.onerror = () => { cleanup(); reject(new Error('Google Maps could not be loaded.')); };
      document.head.append(script);
    });
    window.__swiftHaulGoogleMapsPromise = promise;
    promise.catch(() => { if (window.__swiftHaulGoogleMapsPromise === promise) window.__swiftHaulGoogleMapsPromise = null; });
    return promise;
  };
  const darkStyles = [
    {elementType:'geometry',stylers:[{color:'#17212b'}]},
    {elementType:'labels.text.fill',stylers:[{color:'#d5dde5'}]},
    {elementType:'labels.text.stroke',stylers:[{color:'#17212b'}]},
    {featureType:'administrative',elementType:'geometry.stroke',stylers:[{color:'#526170'}]},
    {featureType:'landscape',elementType:'geometry',stylers:[{color:'#1b2732'}]},
    {featureType:'poi',elementType:'geometry',stylers:[{color:'#202f3b'}]},
    {featureType:'poi',elementType:'labels.text.fill',stylers:[{color:'#aab8c5'}]},
    {featureType:'road',elementType:'geometry',stylers:[{color:'#344454'}]},
    {featureType:'road',elementType:'geometry.stroke',stylers:[{color:'#0e1720'}]},
    {featureType:'road',elementType:'labels.text.fill',stylers:[{color:'#e1e8ef'}]},
    {featureType:'road.highway',elementType:'geometry',stylers:[{color:'#536779'}]},
    {featureType:'transit',elementType:'geometry',stylers:[{color:'#293845'}]},
    {featureType:'water',elementType:'geometry',stylers:[{color:'#0b2638'}]},
    {featureType:'water',elementType:'labels.text.fill',stylers:[{color:'#83a9c2'}]}
  ];
  const vehicleSvg = angle => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 72 72"><defs><linearGradient id="paint" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffffff"/><stop offset=".38" stop-color="#dce5ec"/><stop offset=".72" stop-color="#899aa8"/><stop offset="1" stop-color="#536575"/></linearGradient><linearGradient id="roof" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#a9eaff"/><stop offset="1" stop-color="#23617c"/></linearGradient><linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#d9f6ff"/><stop offset=".45" stop-color="#4e9fbd"/><stop offset="1" stop-color="#153e56"/></linearGradient><filter id="shadow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="2.4"/></filter></defs><g transform="rotate('+angle+' 36 36)"><ellipse cx="36" cy="39" rx="19" ry="27" fill="#000" opacity=".42" filter="url(#shadow)"/><rect x="14" y="18" width="7" height="13" rx="3" fill="#17232d"/><rect x="51" y="18" width="7" height="13" rx="3" fill="#17232d"/><rect x="14" y="42" width="7" height="13" rx="3" fill="#17232d"/><rect x="51" y="42" width="7" height="13" rx="3" fill="#17232d"/><path d="M23 10 Q36 4 49 10 L55 19 Q59 25 59 36 L59 51 Q58 59 51 62 Q36 68 21 62 Q14 59 13 51 L13 36 Q13 25 17 19Z" fill="url(#paint)" stroke="#34495a" stroke-width="1.7"/><path d="M23 15 Q36 10 49 15 L53 25 L19 25Z" fill="url(#glass)" stroke="#f3fbff" stroke-width="1.2"/><path d="M19 27 Q36 23 53 27 L53 44 Q36 48 19 44Z" fill="url(#roof)" stroke="#536b7b" stroke-width="1.2"/><path d="M19 47 Q36 51 53 47 L50 58 Q36 64 22 58Z" fill="url(#glass)" stroke="#f3fbff" stroke-width="1.2"/><path d="M18 20 21 17 25 16 23 24 18 25Z M54 20 51 17 47 16 49 24 54 25Z" fill="#f8fcff"/><path d="M17 49 22 51 21 56 16 54Z M55 49 50 51 51 56 56 54Z" fill="#ff5b58"/><path d="M27 12 Q36 9 45 12" fill="none" stroke="#fff" stroke-width="1.5" opacity=".9"/><path d="M24 37 H48" stroke="#d8f5ff" stroke-width="1.1" opacity=".7"/><path d="M26 58 Q36 62 46 58" fill="none" stroke="#465c6c" stroke-width="1"/></g><circle cx="36" cy="36" r="34" fill="none" stroke="#67d9ff" stroke-opacity=".65" stroke-width="1.5"/></svg>';
    return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
  };
  const createVehicleMarker = (map, maps, initial, title='Driver live location') => {
    let previous = null, current = point(initial), angle = 0;
    const icon = () => ({url:vehicleSvg(angle),scaledSize:new maps.Size(64,64),anchor:new maps.Point(32,32)});
    const marker = new maps.Marker({map,position:current,title,zIndex:10000,icon:icon(),optimized:true});
    return {
      marker,
      setPosition(value) {
        const next = point(value);
        if(!Number.isFinite(next.lat)||!Number.isFinite(next.lng)) return;
        if(previous) {
          const a=previous.lat*Math.PI/180,b=next.lat*Math.PI/180,dl=(next.lng-previous.lng)*Math.PI/180;
          const y=Math.sin(dl)*Math.cos(b),x=Math.cos(a)*Math.sin(b)-Math.sin(a)*Math.cos(b)*Math.cos(dl);
          if(Math.hypot(y,x)>0.0000001) angle=(Math.atan2(y,x)*180/Math.PI+360)%360;
        }
        previous=next;current=next;marker.setPosition(next);marker.setIcon(icon());
      },
      setMap(value){marker.setMap(value);},
      getPosition(){return marker.getPosition();}
    };
  };
  const point = p => ({lat:Number(p.lat ?? p.latitude),lng:Number(p.lng ?? p.longitude)});
  window.SwiftHaulGoogleMaps = {load,darkStyles,createVehicleMarker,createRouteMap:async(element,pickup,dropoff,onError=()=>{})=>{
    const maps=await load(),a=point(pickup),b=point(dropoff);
    if(!Number.isFinite(a.lat)||!Number.isFinite(a.lng)||!Number.isFinite(b.lat)||!Number.isFinite(b.lng))throw new Error('Pickup or drop-off coordinates are invalid.');
    const map=new maps.Map(element,{center:a,zoom:12,mapTypeControl:false,streetViewControl:false,fullscreenControl:false,zoomControl:true,gestureHandling:'greedy',backgroundColor:'#17212b',styles:darkStyles});
    const bounds=new maps.LatLngBounds();bounds.extend(a);bounds.extend(b);
    const marker=(position,title,color)=>new maps.Marker({map,position,title,icon:{path:maps.SymbolPath.CIRCLE,scale:10,fillColor:color,fillOpacity:1,strokeColor:'#fff',strokeWeight:3}});
    marker(a,'Pickup','#176b52');marker(b,'Drop-off','#9eb6d4');
    const direct=new maps.Polyline({map,path:[a,b],strokeColor:'#42d7ff',strokeOpacity:1,strokeWeight:6});map.fitBounds(bounds,52);
    const service=new maps.DirectionsService();
    service.route({origin:a,destination:b,travelMode:maps.TravelMode.DRIVING},(result,status)=>{
      if(status==='OK'&&result?.routes?.[0]){direct.setPath(result.routes[0].overview_path);map.fitBounds(result.routes[0].bounds,52);}
      else onError(new Error('Google road routing is temporarily unavailable; showing the direct pickup-to-drop-off connection.'));
    });
    maps.event.addListener(map,'tilesloaded',()=>{element.dataset.googleMapReady='true';});
    let driverMarker=null,driverPoint=null;
    return {map,fitRoute:()=>{const fitBounds=new maps.LatLngBounds();fitBounds.extend(a);fitBounds.extend(b);if(driverPoint)fitBounds.extend(driverPoint);map.fitBounds(fitBounds,52);},setDriverPosition:position=>{const next=point(position);if(!Number.isFinite(next.lat)||!Number.isFinite(next.lng))return;driverPoint=next;if(!driverMarker)driverMarker=createVehicleMarker(map,maps,next);else driverMarker.setPosition(next);},destroy:()=>{maps.event.clearInstanceListeners(map);if(driverMarker)driverMarker.setMap(null);map.unbindAll();}};
  }};
})();
