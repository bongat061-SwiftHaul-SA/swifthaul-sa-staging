(() => {
  const panel = document.querySelector('#cargo-measurements');
  if (!panel) return;

  const styleId = 'cargo-camera-runtime-style';
  if (!document.getElementById(styleId)) {
    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = `
      .cargo-camera-tools{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px}
      .cargo-camera-open{border:1px solid rgba(192,202,216,.42);border-radius:10px;padding:9px 13px;background:rgba(192,202,216,.10);color:inherit;font:inherit;cursor:pointer}
      .cargo-camera-help{font-size:.8rem;color:var(--muted,#aeb8c7);line-height:1.45}
      .cargo-camera-dialog{position:fixed;inset:0;z-index:10050;background:rgba(3,5,8,.94);display:none;align-items:center;justify-content:center;padding:env(safe-area-inset-top) 14px env(safe-area-inset-bottom);box-sizing:border-box}
      .cargo-camera-dialog[data-open="true"]{display:flex}
      .cargo-camera-shell{width:min(720px,100%);max-height:100%;overflow:auto;background:#10151d;border:1px solid rgba(192,202,216,.35);border-radius:18px;padding:16px;box-sizing:border-box;color:#f4f6f8}
      .cargo-camera-shell h3{margin:0 0 8px}
      .cargo-camera-shell p{color:#b6c0cc;line-height:1.5}
      .cargo-camera-video-wrap{position:relative;background:#030507;border-radius:12px;overflow:hidden;min-height:190px;display:grid;place-items:center}
      .cargo-camera-video{display:block;width:100%;max-height:58vh;object-fit:contain}
      .cargo-camera-frame{position:absolute;inset:12%;border:1px solid rgba(255,255,255,.55);border-radius:8px;pointer-events:none}
      .cargo-camera-actions{display:flex;gap:9px;flex-wrap:wrap;margin-top:12px}
      .cargo-camera-actions button{flex:1;min-width:120px}
      .cargo-camera-capture{background:#d8dde4!important;color:#111820!important}
      .cargo-camera-close{background:transparent!important;border:1px solid #687382!important;color:#e7ebf0!important}\n      .cargo-camera-picker{background:rgba(255,255,255,.08)!important;border:1px solid #687382!important;color:#e7ebf0!important}
      .cargo-camera-status{min-height:1.5em;font-size:.9rem}
      @media(max-width:480px){.cargo-camera-shell{padding:12px;border-radius:14px}.cargo-camera-actions{display:grid;grid-template-columns:1fr 1fr}.cargo-camera-video{max-height:48vh}}
    `;
    document.head.append(style);
  }

  const dialog = document.createElement('div');
  dialog.className = 'cargo-camera-dialog';
  dialog.dataset.open = 'false';
  dialog.setAttribute('role','dialog');
  dialog.setAttribute('aria-modal','true');
  dialog.setAttribute('aria-label','Capture cargo evidence');
  dialog.innerHTML = `
    <section class="cargo-camera-shell">
      <h3>Capture cargo evidence</h3>
      <p>Keep the whole item visible. For parcel evidence, include a tape measure or ruler in at least one photo. Enter the measured dimensions and scale weight separately.</p>
      <div class="cargo-camera-video-wrap">
        <video class="cargo-camera-video" autoplay muted playsinline></video>
        <span class="cargo-camera-frame" aria-hidden="true"></span>
      </div>
      <p class="cargo-camera-status" role="status" aria-live="polite">Requesting camera access…</p>
      <div class="cargo-camera-actions">
        <button type="button" class="cargo-camera-capture" disabled>Take photo</button>
        <button type="button" class="cargo-camera-picker">Use photo picker</button>
        <button type="button" class="cargo-camera-close">Close camera</button>
      </div>
    </section>`;
  document.body.append(dialog);

  const video = dialog.querySelector('video');
  const status = dialog.querySelector('.cargo-camera-status');
  const capture = dialog.querySelector('.cargo-camera-capture');
  const close = dialog.querySelector('.cargo-camera-close');
  const picker = dialog.querySelector('.cargo-camera-picker');
  let stream = null;
  let activeInput = null;
  let previousFocus = null;

  const stop = () => {
    if (stream) stream.getTracks().forEach(track => track.stop());
    stream = null;
    video.srcObject = null;
    capture.disabled = true;
  };
  const closeDialog = () => {
    stop();
    dialog.dataset.open = 'false';
    activeInput = null;
    if (previousFocus?.isConnected) previousFocus.focus();
  };
  const fileFromCanvas = canvas => new Promise((resolve,reject) => {
    canvas.toBlob(blob => {
      if (!blob) return reject(new Error('The camera could not prepare this photo. Try again.'));
      resolve(new File([blob], 'swifthaul-cargo-'+Date.now()+'.jpg', {type:'image/jpeg',lastModified:Date.now()}));
    },'image/jpeg',.88);
  });
  const attachFile = (input,file) => {
    const transfer = new DataTransfer();
    if (input.multiple) [...input.files].forEach(existing => transfer.items.add(existing));
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  };
  const openCamera = async input => {
    // Prefer Capacitor's native camera on Android. It handles runtime permission
    // prompts and launches the system camera instead of relying on WebView getUserMedia.
    const nativeCamera = window.swiftHaulNativeCamera;
    if (nativeCamera?.getPhoto) {
      activeInput = input;
      previousFocus = document.activeElement;
      dialog.dataset.open = 'true';
      status.textContent = 'Opening your phone camera…';
      try {
        const photo = await nativeCamera.getPhoto({ quality: 88 });
        if (!photo?.webPath) throw new Error('The phone camera did not return a photo. Please try again.');
        const response = await fetch(photo.webPath);
        if (!response.ok) throw new Error('The captured photo could not be read. Please try again.');
        const blob = await response.blob();
        const file = new File([blob], 'swifthaul-cargo-'+Date.now()+'.jpg', {
          type: blob.type || 'image/jpeg', lastModified: Date.now()
        });
        if (file.size > 8*1024*1024) throw new Error('Photo is larger than 8 MB. Please retake it at a lower resolution.');
        attachFile(input,file);
        status.textContent = 'Photo added to the cargo evidence form.';
        closeDialog();
      } catch (error) {
        const message = String(error?.message || '');
        status.textContent = /cancel/i.test(message)
          ? 'Camera cancelled. You can try again or use the photo picker.'
          : (message || 'The phone camera could not start. Check camera permission in Android settings or use the photo picker.');
      }
      return;
    }
    activeInput = input;
    previousFocus = document.activeElement;
    dialog.dataset.open = 'true';
    status.textContent = 'Checking camera permission…';
    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent = 'Live camera is not available in this browser. Use the photo picker below instead.';
      input.click();
      closeDialog();
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio:false,
        video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}
      });
      video.srcObject = stream;
      await video.play();
      capture.disabled = false;
      status.textContent = 'Camera ready. Check focus and lighting before capturing.';
    } catch (error) {
      stop();
      const reason = error?.name === 'NotAllowedError' ? 'Camera permission was denied. Allow camera access in browser settings or use the photo picker.'
        : error?.name === 'NotFoundError' ? 'No camera was found. Use the photo picker instead.'
        : error?.name === 'NotReadableError' ? 'The camera is busy in another app. Close it and try again.'
        : 'The camera could not start. Use the photo picker instead.';
      status.textContent = reason;
    }
  };

  panel.querySelectorAll('input[type="file"][name="evidence"]').forEach(input => {
    const label = input.closest('label');
    if (!label || label.querySelector('.cargo-camera-open')) return;
    const tools = document.createElement('div');
    tools.className = 'cargo-camera-tools';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'cargo-camera-open';
    button.textContent = 'Open in-app camera';
    button.addEventListener('click',() => openCamera(input));
    const help = document.createElement('span');
    help.className = 'cargo-camera-help';
    help.textContent = input.multiple ? 'Capture up to 6 photos using the camera or picker.' : 'Camera capture or normal photo upload.';
    tools.append(button,help);
    label.append(tools);
  });

  capture.addEventListener('click',async() => {
    if (!activeInput || !video.videoWidth || !video.videoHeight) {
      status.textContent = 'Wait for the camera image to appear, then try again.';
      return;
    }
    if (activeInput.multiple && activeInput.files.length >= 6) {
      status.textContent = 'The maximum of 6 evidence photos has been reached.';
      return;
    }
    capture.disabled = true;
    try {
      const scale = Math.min(1,1600/video.videoWidth);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(video.videoWidth*scale);
      canvas.height = Math.round(video.videoHeight*scale);
      canvas.getContext('2d',{alpha:false}).drawImage(video,0,0,canvas.width,canvas.height);
      const file = await fileFromCanvas(canvas);
      if (file.size > 8*1024*1024) throw new Error('Photo is larger than 8 MB. Move closer and try again.');
      attachFile(activeInput,file);
      const count = activeInput.files.length;
      status.textContent = activeInput.multiple
        ? 'Photo added ('+count+' of up to 6). Capture another angle or close the camera.'
        : 'Photo added to the form. Close the camera when finished.';
      if (!activeInput.multiple) closeDialog();
    } catch (error) {
      status.textContent = error.message || 'Photo capture failed. Please try again.';
    } finally {
      if (dialog.dataset.open === 'true' && stream) capture.disabled = false;
    }
  });
  picker.addEventListener('click',() => {const input=activeInput;closeDialog();input?.click();});
  close.addEventListener('click',closeDialog);
  dialog.addEventListener('click',event => {if(event.target===dialog)closeDialog();});
  document.addEventListener('keydown',event => {if(event.key==='Escape'&&dialog.dataset.open==='true')closeDialog();});
  document.addEventListener('visibilitychange',() => {if(document.hidden&&dialog.dataset.open==='true')closeDialog();});
  window.addEventListener('pagehide',stop);
})();
