(() => {
  'use strict';
  function boot() {
  const menu = document.querySelector('.customer-more-panel');
  if (!menu) return false;
  if (document.getElementById('driver-dash-launch')) return true;

  const launch = document.createElement('button');
  launch.type = 'button';
  launch.id = 'driver-dash-launch';
  launch.className = 'driver-dash-launch';
  // Keep the game discoverable after refreshes; availability only changes the hint copy.
  launch.hidden = false;
  launch.innerHTML = '<span class="driver-dash-launch-icon" aria-hidden="true">🚚</span><span><strong>Play SwiftHaul Driver Dash</strong><small>Take a quick delivery run while you wait</small></span><span aria-hidden="true">→</span>';
  launch.classList.add('customer-more-link','driver-dash-menu-launch');
  menu.prepend(launch);

  const overlay = document.createElement('section');
  overlay.className = 'driver-dash-overlay';
  overlay.id = 'driver-dash-overlay';
  overlay.hidden = true;
  overlay.setAttribute('role','dialog');
  overlay.setAttribute('aria-modal','true');
  overlay.setAttribute('aria-labelledby','driver-dash-title');
  overlay.innerHTML = `
    <div class="driver-dash-panel">
      <header class="driver-dash-header">
        <div class="driver-dash-heading"><p class="driver-dash-kicker">SWIFTHAUL MINI GAME</p><h2 id="driver-dash-title">Driver Dash</h2><p>Collect parcels. Avoid traffic, cars and trees. Beat your best score.</p></div>
        <div class="driver-dash-top-actions">
          <button type="button" class="driver-dash-audio-toggle" data-dash-game-sound aria-pressed="false" title="Toggle Driver Dash game sounds">🔊 Game</button>
          <button type="button" class="driver-dash-audio-toggle" data-dash-ad-sound aria-pressed="false" title="Toggle AdMob video sound">🔊 Ads</button>
          <button type="button" class="driver-dash-menu-toggle" aria-expanded="false" aria-controls="driver-dash-info">Points &amp; rules <span aria-hidden="true">⌄</span></button>
          <button type="button" class="driver-dash-minimize" aria-label="Minimise game" title="Minimise">−</button>
          <button type="button" class="driver-dash-close" aria-label="Close game" title="Close">×</button>
        </div>
      </header>
      <div class="driver-dash-info" id="driver-dash-info" hidden>
        <div class="driver-dash-info-header"><div><p class="driver-dash-kicker">SWIFTHAUL DRIVER DASH</p><h3>Points &amp; rules</h3></div><button type="button" class="driver-dash-info-close" aria-label="Close points and rules" title="Close">×</button></div>
      <section class="driver-dash-rewards" data-dash-rewards hidden><strong>SwiftHaul Dash Rewards</strong><p data-reward-progress>Sign in to earn reward points.</p><div class="driver-dash-reward-track"><span data-reward-fill></span></div><small data-reward-best>Account best score: —</small><p data-reward-history class="driver-dash-reward-history">Your reward milestones will appear here.</p><div data-reward-wallet style="display:grid;gap:8px;margin-top:12px"></div><p class="driver-dash-reward-note">Milestone vouchers: 1,000 pts = R10 · 2,500 pts = R20 · 5,000 pts = R40. Separate cash-out: 15,000 available points = R150; if unclaimed, upgrades to R500 at 25,000 (Admin review). Daily play bonus: +50 once per day; +25 extra on every 5th consecutive day. At 15,000 lifetime points, Challenge Stage unlocks.</p><p class="driver-dash-ad-daily-status" data-ad-reward-counter role="status" aria-live="polite">Loading today’s rewarded-ad allowance…</p></section>
      <p class="driver-dash-game-boost-locked" data-game-boost-locked>Sign in and complete a rewarded ad to unlock the Game Boost shop.</p>
       <section class="driver-dash-game-boost" data-game-boost-shop aria-label="Game Boost Points" hidden>
        <div class="driver-dash-game-boost-heading"><strong>Game Boost Points</strong><span data-game-boost-balance>Sign in to view your balance.</span></div>
        <p>Earn 300 points for each completed and verified rewarded ad, up to 3 ads per day. These points are separate from Dash Rewards and have no cash-out or voucher value.</p>
        <strong class="driver-dash-game-boost-subtitle">Non-cash game benefits</strong>
        <div class="driver-dash-game-boost-actions" data-game-boost-actions></div>
        <p data-game-boost-status>Game Boost Points can only be spent on these in-game benefits. They have no cash, voucher or delivery value.</p>
        <small>Extra life: 100 · Continue +30 seconds: 150 · +100 game score: 100 · Skip one stage for this run: 300</small>
      </section>
      <section class="driver-dash-rules"><strong>How to play &amp; rules</strong><ul><li>Tap Start to begin a 60-second delivery run.</li><li>Use the left and right arrows, or swipe on the road, to steer.</li><li>Collect parcels for +10 points. Avoid obstacles; collisions cost points and time.</li><li>Personal best scores are saved on this device. Dash Rewards points are saved only for eligible signed-in online rounds.</li><li>Verified AdMob rewards add separate Game Boost Points for non-cash game benefits. Offline play remains available, but offline rounds and offline ads do not award account points.</li><li>Stages unlock permanently at 5,000, 10,000 and 15,000 lifetime eligible points: City Driver, Highway Pro and SwiftHaul Legend.</li><li>Voucher milestones and cash-out are separate rewards. R150 unlocks at 15,000 available, unspent points and automatically upgrades to R500 at 25,000 if you have not requested it. Claiming a voucher spends its milestone points.</li><li>Game points never affect delivery prices, driver matching or driver earnings.</li></ul></section>
      </div>
      <div class="driver-dash-stats"><span>Score <strong data-dash-score>0</strong></span><span>Time <strong data-dash-time>60</strong>s</span><span>Best <strong data-dash-best>0</strong></span></div>
      <canvas class="driver-dash-canvas" width="360" height="480" aria-label="Delivery van game. Use the left and right controls to collect parcels and avoid traffic obstacles."></canvas>
      <p class="driver-dash-message" role="status" aria-live="polite">Tap Start, then steer left and right to collect parcels.</p>
      <div class="driver-dash-controls"><button type="button" data-dash-left aria-label="Steer left">←</button><button type="button" data-dash-start>Start game</button><button type="button" data-dash-right aria-label="Steer right">→</button></div>
      <p class="driver-dash-footnote">Dash Rewards and Game Boost Points are separate. Game Boost Points are non-cash only; neither balance affects delivery prices, driver matching or driver earnings.</p>
    </div>`;
  document.body.append(overlay);
  const canvas=overlay.querySelector('canvas'), ctx=canvas.getContext('2d');
  const scoreEl=overlay.querySelector('[data-dash-score]'), timeEl=overlay.querySelector('[data-dash-time]'), bestEl=overlay.querySelector('[data-dash-best]');
  const startBtn=overlay.querySelector('[data-dash-start]'), message=overlay.querySelector('.driver-dash-message');
  const gameSoundButton=overlay.querySelector('[data-dash-game-sound]'), adSoundButton=overlay.querySelector('[data-dash-ad-sound]');
  const GAME_SOUND_KEY='swifthaul-driver-dash-game-sound-muted-v1', AD_SOUND_KEY='swifthaul-driver-dash-ad-sound-muted-v1';
  const readMuted=key=>{try{return localStorage.getItem(key)==='true'}catch{return false}};
  let gameSoundMuted=readMuted(GAME_SOUND_KEY), adSoundMuted=readMuted(AD_SOUND_KEY);
  function syncAudioControls(){
    gameSoundButton.textContent=gameSoundMuted?'🔇 Game':'🔊 Game';
    gameSoundButton.setAttribute('aria-pressed',String(gameSoundMuted));
    gameSoundButton.setAttribute('aria-label',gameSoundMuted?'Turn Driver Dash game sounds on':'Mute Driver Dash game sounds');
    gameSoundButton.title=gameSoundMuted?'Game milestone sounds are muted':'Game milestone sounds are on';
    adSoundButton.textContent=adSoundMuted?'🔇 Ads':'🔊 Ads';
    adSoundButton.setAttribute('aria-pressed',String(adSoundMuted));
    adSoundButton.setAttribute('aria-label',adSoundMuted?'Turn AdMob video sound on':'Mute AdMob video sound');
    adSoundButton.title=adSoundMuted?'AdMob video audio is muted':'AdMob video audio is on';
  }
  gameSoundButton.addEventListener('click',()=>{
    gameSoundMuted=!gameSoundMuted;
    try{localStorage.setItem(GAME_SOUND_KEY,String(gameSoundMuted))}catch{}
    syncAudioControls();
  });
  adSoundButton.addEventListener('click',()=>{
    adSoundMuted=!adSoundMuted;
    try{localStorage.setItem(AD_SOUND_KEY,String(adSoundMuted))}catch{}
    syncAudioControls();
    document.dispatchEvent(new CustomEvent('swifthaul:ad-audio-preference-change',{detail:{muted:adSoundMuted}}));
  });
  syncAudioControls();
  const rewardsPanel=overlay.querySelector('[data-dash-rewards]'), rewardProgress=overlay.querySelector('[data-reward-progress]'), rewardFill=overlay.querySelector('[data-reward-fill]'), rewardBest=overlay.querySelector('[data-reward-best]'), rewardHistory=overlay.querySelector('[data-reward-history]'), rewardWallet=overlay.querySelector('[data-reward-wallet]'), gameBoostShop=overlay.querySelector('[data-game-boost-shop]'), gameBoostLocked=overlay.querySelector('[data-game-boost-locked]'), gameBoostBalance=overlay.querySelector('[data-game-boost-balance]'), gameBoostStatus=overlay.querySelector('[data-game-boost-status]'), gameBoostActions=overlay.querySelector('[data-game-boost-actions]');
  let rewardRoundId=null, rewardEligible=false, rewardSubmitting=false, rewardSummary=null, lifetimeRewardPoints=0, currentStage=1, eligibleScore=0;
  let gameBoostPoints=0, extraLifeUsed=false, pendingCollisionRestore=null, continueUsed=false, stageSkipUsed=false, runHasEnded=false;
  const REWARD_TERMS_VERSION='2026-12-06-v2';
  function confirmRewardTerms(action){
    return new Promise(resolve=>{
      const voucher=action==='voucher';
      const modal=document.createElement('section');
      modal.className='driver-dash-terms-overlay';
      modal.setAttribute('role','dialog');
      modal.setAttribute('aria-modal','true');
      modal.setAttribute('aria-labelledby','driver-dash-terms-title');
      const heading=voucher?'Dash Rewards voucher Terms and Conditions':'Dash Rewards cash-out Terms and Conditions';
      const details=voucher
        ? '<p>Before a voucher is issued, please review how Dash Rewards works:</p><ul><li>Points are earned only from completed, eligible Driver Dash rounds while you are signed in. Guest and offline games do not earn account rewards.</li><li>Voucher milestones are 1,000 points for R10, 2,500 points for R20 and 5,000 points for R40. The 5,000-point cycle then restarts; lifetime points remain.</li><li>Earn +50 daily bonus points once per day, plus +25 extra on every fifth consecutive day you complete an eligible round.</li><li>A separate cash-out is available at 15,000 available, unspent points for R150. If you do not request it and your balance reaches 25,000, it automatically upgrades to R500. Admin review is required. A paid cash-out forfeits unused points and resets the cycle.</li><li>Claiming a voucher deducts the milestone points from your available balance. The voucher code is issued immediately after you accept these terms; no Admin approval is needed.</li><li>Use the code in the SwiftHaul booking checkout. It applies to one delivery booking with a quoted delivery total of at least R200.</li><li>The discount cannot exceed the voucher value or reduce the amount payable below R1. Each voucher can be used once and is not a cash payout.</li></ul>'
        : '<p>Please review the cash-out rules before requesting payment:</p><ul><li>A cash-out request requires at least 15,000 unused points and pays R150. If you wait until 25,000 points, the amount automatically upgrades to R500.</li><li>If the cash-out is paid, unused points and unredeemed milestones are forfeited and the points cycle resets.</li><li>Cash-out requests are reviewed and paid by SwiftHaul Admin. Your points remain held while a request is pending.</li><li>Rejecting a cash-out request leaves your points available.</li></ul>';
      modal.innerHTML='<div class="driver-dash-terms-dialog"><div class="driver-dash-terms-heading"><p class="driver-dash-kicker">PLEASE READ BEFORE CONTINUING</p><h3 id="driver-dash-terms-title">'+heading+'</h3></div><div class="driver-dash-terms-copy">'+details+'</div><label class="driver-dash-terms-check"><input type="checkbox" data-reward-terms-check><span>I have read and agree to the Terms and Conditions above.</span></label><div class="driver-dash-terms-actions"><button type="button" data-terms-cancel>Cancel</button><button type="button" data-terms-accept disabled>'+(voucher?'Accept & issue voucher':'Accept & request cash-out')+'</button></div></div>';
      const check=modal.querySelector('[data-reward-terms-check]');
      const accept=modal.querySelector('[data-terms-accept]');
      const finish=value=>{modal.remove();resolve(value);};
      check.addEventListener('change',()=>{accept.disabled=!check.checked;});
      modal.querySelector('[data-terms-cancel]').addEventListener('click',()=>finish(false));
      accept.addEventListener('click',()=>{if(check.checked)finish(true);});
      modal.addEventListener('click',event=>{if(event.target===modal)finish(false);});
      modal.addEventListener('keydown',event=>{if(event.key==='Escape')finish(false);});
      document.body.append(modal);
      check.focus();
    });
  }
  function playMilestoneChime(){
    if(gameSoundMuted)return;
    try{const AudioCtx=window.AudioContext||window.webkitAudioContext;if(!AudioCtx)return;const audio=new AudioCtx();const now=audio.currentTime;[659.25,783.99,987.77].forEach((hz,i)=>{const osc=audio.createOscillator(),gain=audio.createGain();osc.type='sine';osc.frequency.value=hz;gain.gain.setValueAtTime(.0001,now+i*.13);gain.gain.exponentialRampToValueAtTime(.12,now+i*.13+.025);gain.gain.exponentialRampToValueAtTime(.0001,now+i*.13+.22);osc.connect(gain);gain.connect(audio.destination);osc.start(now+i*.13);osc.stop(now+i*.13+.24);});setTimeout(()=>audio.close().catch(()=>{}),900);}catch{}
  }
  function showStageCongratulations(stage){
    const names=['Rookie Driver','City Driver','Highway Pro','SwiftHaul Legend'];
    const thresholds=[0,5000,10000,15000];
    const name=names[stage-1]||names[0];
    const banner=document.createElement('section');
    banner.className='driver-dash-milestone-overlay';
    banner.setAttribute('role','dialog');
    banner.setAttribute('aria-modal','true');
    banner.setAttribute('aria-labelledby','driver-dash-stage-title');
    const card=document.createElement('div');card.className='driver-dash-milestone-card';
    const close=document.createElement('button');close.type='button';close.className='driver-dash-milestone-close';close.setAttribute('aria-label','Close stage unlocked message');close.textContent='×';
    const kicker=document.createElement('p');kicker.className='driver-dash-kicker';kicker.textContent='NEW DRIVER DASH STAGE';
    const title=document.createElement('h3');title.id='driver-dash-stage-title';title.textContent='🏆 Stage '+stage+' unlocked!';
    const copy=document.createElement('p');copy.textContent='Congratulations! You have unlocked '+name+' at '+thresholds[stage-1].toLocaleString()+' lifetime eligible points.';
    const note=document.createElement('small');note.textContent='This stage stays unlocked permanently, even when you redeem vouchers or cash out points.';
    const dismiss=document.createElement('button');dismiss.type='button';dismiss.textContent='Continue playing';dismiss.addEventListener('click',()=>banner.remove());
    close.addEventListener('click',()=>banner.remove());banner.addEventListener('click',e=>{if(e.target===banner)banner.remove();});banner.addEventListener('keydown',e=>{if(e.key==='Escape')banner.remove();});
    card.append(close,kicker,title,copy,note,dismiss);banner.append(card);overlay.append(banner);close.focus();playMilestoneChime();
  }
  function showMilestoneCongratulations(milestones){
    if(!milestones.length)return;
    const m=milestones.sort((a,b)=>Number(a.milestone_points)-Number(b.milestone_points))[0];
    const points=Number(m.milestone_points),value=Number(m.reward_cents||0)/100;
    const banner=document.createElement('section');banner.className='driver-dash-milestone-overlay';banner.setAttribute('role','dialog');banner.setAttribute('aria-modal','true');banner.setAttribute('aria-labelledby','driver-dash-milestone-title');
    const card=document.createElement('div');card.className='driver-dash-milestone-card';
    const close=document.createElement('button');close.type='button';close.className='driver-dash-milestone-close';close.setAttribute('aria-label','Close congratulations');close.textContent='×';
    const kicker=document.createElement('p');kicker.className='driver-dash-kicker';kicker.textContent='SWIFTHAUL DASH REWARDS';
    const title=document.createElement('h3');title.id='driver-dash-milestone-title';title.textContent='🎉 Congratulations!';
    const copy=document.createElement('p');copy.textContent='You have reached the '+points.toLocaleString()+'-point milestone and unlocked a R'+value.toFixed(0)+' delivery voucher.';
    const note=document.createElement('small');note.textContent='Your milestone is ready in Points & rules. Choose Redeem when you want to issue your voucher. Closing this message does not use or remove your points.';
    const actions=document.createElement('div');actions.className='driver-dash-milestone-actions';
    const view=document.createElement('button');view.type='button';view.textContent='View reward';view.addEventListener('click',()=>{banner.remove();infoPanel.hidden=false;menuToggle.setAttribute('aria-expanded','true');menuToggle.querySelector('span').textContent='⌃';overlay.querySelector('.driver-dash-info-close').focus();});
    const dismiss=document.createElement('button');dismiss.type='button';dismiss.textContent='Close';dismiss.addEventListener('click',()=>banner.remove());
    close.addEventListener('click',()=>banner.remove());banner.addEventListener('click',e=>{if(e.target===banner)banner.remove();});banner.addEventListener('keydown',e=>{if(e.key==='Escape')banner.remove();});
    actions.append(view,dismiss);card.append(close,kicker,title,copy,note,actions);banner.append(card);overlay.append(banner);close.focus();playMilestoneChime();
  }
  function signedInCustomer(){return document.body.dataset.authState==='authenticated'&&document.body.dataset.guestPreview!=='true'&&!!window.swiftHaulSupabase;}
  async function refreshAdRewardDailyStatus(){
    const counter=overlay.querySelector('[data-ad-reward-counter]');
    if(!counter)return;
    if(!signedInCustomer()){counter.textContent='Sign in to view your daily rewarded-ad allowance.';return;}
    counter.textContent='Loading today’s rewarded-ad allowance…';
    try{
      const {data,error}=await window.swiftHaulSupabase.functions.invoke('customer-dash-rewards',{method:'POST',body:{action:'ad_reward_daily_status'}});
      if(error)throw error;
      counter.textContent=Number(data.used_today||0)+' of 3 rewarded ads used today · '+Number(data.remaining_today||0)+' remaining · '+Number(data.points_earned_today||0)+' Game Boost Points earned from ads today. Rewarded ads are available in the Android app.';
    }catch{
      counter.textContent='Daily ad counter is temporarily unavailable. Reconnect and open Points & rules again.';
    }
  }
  const GAME_BOOST_COSTS={extra_life:100,continue_run:150,bonus_score:100,skip_stage:300};
  async function spendGameBoost(benefit){
    if(!signedInCustomer())throw new Error('Sign in and reconnect before spending Game Boost Points.');
    const requestId=crypto.randomUUID();
    const {data,error}=await window.swiftHaulSupabase.functions.invoke('customer-dash-rewards',{body:{action:'spend_game_boost',benefit,request_id:requestId}});
    if(error)throw error;
    gameBoostPoints=Number(data?.result?.balance_after??data?.balance_after??gameBoostPoints);
    await refreshRewards();
    return data?.result||data;
  }
  function makeBoostButton(label,cost,enabled,handler){
    const button=document.createElement('button');button.type='button';button.className='driver-dash-game-boost-button';
    button.textContent=label+' · '+cost+' pts';button.disabled=!enabled||gameBoostPoints<cost;
    button.addEventListener('click',async()=>{
      if(button.disabled)return;button.disabled=true;
      try{await handler();}catch(error){gameBoostStatus.textContent=error?.message==='insufficient_game_boost_points'?'Not enough Game Boost Points for this benefit.':'Could not spend Game Boost Points. Your balance has not been changed.';button.disabled=false;}
      renderGameBoostActions();
    });
    return button;
  }
  function renderGameBoostActions(){
    if(!gameBoostActions)return;
    gameBoostActions.replaceChildren();
    const extra=makeBoostButton('Extra life after collision',100,running&&!!pendingCollisionRestore&&!extraLifeUsed,async()=>{
      const restore=pendingCollisionRestore;await spendGameBoost('extra_life');
      score=restore.score;eligibleScore=restore.eligibleScore;seconds=restore.seconds;scoreEl.textContent=score;timeEl.textContent=seconds;
      pendingCollisionRestore=null;extraLifeUsed=true;gameBoostStatus.textContent='Extra life used. Your last collision has been reversed.';message.textContent='Extra life activated — collision penalty restored.';
    });
    const cont=makeBoostButton('Continue run (+30 sec)',150,runHasEnded&&!running&&!continueUsed,async()=>{
      await spendGameBoost('continue_run');continueUsed=true;runHasEnded=false;rewardRoundId=null;rewardEligible=false;rewardSubmitting=false;
      seconds=30;runStartedAt=Date.now()-30000;frame=30000;lastTime=0;lastSpawn=frame;items=[];running=true;
      document.dispatchEvent(new CustomEvent('swifthaul:dash-game-state',{detail:{active:true,visible:true}}));
      startBtn.textContent='Continue';timeEl.textContent='30';message.textContent='Bonus run: 30 seconds. This extra time does not add Dash Rewards points.';renderGameBoostActions();raf=requestAnimationFrame(tick);
    });
    const bonus=makeBoostButton('Add 100 game-score points',100,running,async()=>{
      await spendGameBoost('bonus_score');score+=100;scoreEl.textContent=score;saveBestIfNeeded();
      gameBoostStatus.textContent='100 game-score points added. Purchased score does not count towards Dash Rewards or cash-out.';message.textContent='100 bonus game-score points added — no Dash Rewards points were added.';
    });
    const skip=makeBoostButton('Skip to next stage (this run)',300,running&&currentStage<4&&!stageSkipUsed,async()=>{
      await spendGameBoost('skip_stage');currentStage=Math.min(4,currentStage+1);stageSkipUsed=true;
      const names=['Rookie Driver','City Driver','Highway Pro','SwiftHaul Legend'];
      gameBoostStatus.textContent='Stage advanced for this run only. Permanent stage unlocks still depend on eligible lifetime points.';
      message.textContent='Practice stage skipped. Now playing Stage '+currentStage+' · '+names[currentStage-1]+'.';
    });
    gameBoostActions.append(extra,cont,bonus,skip);
  }
  async function refreshRewards(options={}){
    void refreshAdRewardDailyStatus();
    rewardsPanel.hidden=false;
    if(!signedInCustomer()){rewardProgress.textContent='Sign in to earn Dash Rewards points. Guest and offline games are for fun only.';rewardFill.style.width='0%';rewardBest.textContent='Account best score: sign in to view';rewardHistory.textContent='Sign in to see your saved points and available vouchers.';gameBoostShop.hidden=true;gameBoostLocked.hidden=false;gameBoostLocked.textContent='Sign in and complete a rewarded ad to unlock the Game Boost shop.';gameBoostBalance.textContent='Sign in to view your Game Boost Points.';gameBoostStatus.textContent='Complete a rewarded ad online in the Android app to earn 300 non-cash Game Boost Points.';rewardWallet.replaceChildren();return;}
    try{const {data,error}=await window.swiftHaulSupabase.functions.invoke('customer-dash-rewards',{method:'GET'});if(error)throw error;const previousMilestoneIds=options.previousMilestoneIds||new Set();const newMilestones=options.announceNew?(data.milestones||[]).filter(m=>!previousMilestoneIds.has(m.id)&&[1000,2500,5000].includes(Number(m.milestone_points))):[];rewardSummary=data;const s=data.summary||{};const boostPoints=Number(s.game_boost_points||0);gameBoostPoints=boostPoints;gameBoostBalance.textContent=boostPoints.toLocaleString()+' Game Boost Points available';gameBoostShop.hidden=boostPoints<=0;gameBoostLocked.hidden=boostPoints>0;gameBoostLocked.textContent='Watch a completed and verified rewarded ad in the Android app to unlock the Game Boost shop with 300 non-cash points.';gameBoostStatus.textContent='Spend only on in-game benefits. Purchased game score and bonus play time never increase Dash Rewards, vouchers or cash-out.';renderGameBoostActions();lifetimeRewardPoints=Number(s.lifetime_points||0);const unlockedStage=lifetimeRewardPoints>=15000?4:lifetimeRewardPoints>=10000?3:lifetimeRewardPoints>=5000?2:1;try{const {data:{user}}=await window.swiftHaulSupabase.auth.getUser();const stageKey='swifthaul-dash-stage-unlocked:'+String(user?.id||'account');const priorStage=Math.max(1,Number(localStorage.getItem(stageKey)||1));if(unlockedStage>priorStage)showStageCongratulations(unlockedStage);localStorage.setItem(stageKey,String(Math.max(priorStage,unlockedStage)));}catch{}const pts=Number(s.cycle_points||0);rewardProgress.textContent='Voucher cycle '+(s.cycle_number||1)+': '+pts.toLocaleString()+' / 5,000 pts · Lifetime '+Number(s.lifetime_points||0).toLocaleString()+' pts · Cash-out: '+Number(s.available_points||0).toLocaleString()+' available · R150 at 15,000 / R500 at 25,000';rewardFill.style.width=Math.min(100,pts/50)+'%';rewardBest.textContent='Account best score: '+Number(s.best_score||0).toLocaleString()+' · All-time personal best';const pending=(data.milestones||[]).filter(m=>m.status==='pending');if(pending.length)rewardProgress.textContent+=' · '+pending.length+' earlier milestone(s) under review';rewardHistory.textContent=(data.milestones||[]).slice(0,6).map(m=>m.milestone_points.toLocaleString()+' points: '+(m.status==='approved'?'Ready to claim':m.status==='pending'?'Under review':m.status==='rejected'?'Not approved':m.status==='forfeited'?'Forfeited after cash-out':'Voucher issued')).join('  |  ')||'No reward milestones reached yet.';
      rewardWallet.replaceChildren();
      if(newMilestones.length)showMilestoneCongratulations(newMilestones);
      const balance=document.createElement('p');balance.textContent='Available eligible Dash Rewards points: '+Number(s.available_points||0).toLocaleString()+' · Points used: '+Number(s.points_spent||0).toLocaleString();rewardWallet.append(balance);
      const availablePoints=Number(s.available_points||0);
      const cashoutSection=document.createElement('section');cashoutSection.className='driver-dash-cashout-showcase';cashoutSection.setAttribute('aria-label','R150 to R500 cash-out challenge');
      const visual=document.createElement('div');visual.className='driver-dash-cashout-visual';visual.setAttribute('aria-hidden','true');
      const coinStack=document.createElement('div');coinStack.className='driver-dash-cashout-coins';
      for(let i=0;i<4;i++){const coin=document.createElement('span');coin.className='driver-dash-cashout-coin';coin.textContent='R';coinStack.append(coin);}
      const vault=document.createElement('div');vault.className='driver-dash-cashout-vault';vault.innerHTML='<span class="driver-dash-vault-ring"></span><span class="driver-dash-vault-core">'+(availablePoints>=25000?'R500':'R150')+'</span>';
      visual.append(coinStack,vault);
      const details=document.createElement('div');details.className='driver-dash-cashout-details';
      const tag=document.createElement('span');tag.className='driver-dash-cashout-tag';tag.textContent='THE BIG REWARD';
      const heading=document.createElement('h4');heading.textContent=availablePoints>=25000?'Your R500 cash-out is unlocked':availablePoints>=15000?'Your R150 cash-out is unlocked':'Unlock your R150 cash-out';
      const intro=document.createElement('p');intro.textContent='Reach 15,000 available, unused points for R150. If you keep saving and reach 25,000 before requesting it, your reward automatically upgrades to R500.';
      const progressLabel=document.createElement('div');progressLabel.className='driver-dash-cashout-progress-label';
      const progressText=document.createElement('strong');progressText.textContent=availablePoints.toLocaleString()+' available · R150 at 15,000 · R500 at 25,000';
      const percent=document.createElement('span');percent.textContent=Math.min(100,availablePoints/250)+'%';progressLabel.append(progressText,percent);
      const track=document.createElement('div');track.className='driver-dash-cashout-track';track.setAttribute('role','progressbar');track.setAttribute('aria-label','Progress towards cash-out tiers');track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax','25000');track.setAttribute('aria-valuenow',String(Math.min(25000,availablePoints)));
      const fill=document.createElement('span');fill.style.width=Math.min(100,availablePoints/250)+'%';track.append(fill);
      const remaining=document.createElement('p');remaining.className='driver-dash-cashout-remaining';remaining.textContent=availablePoints>=25000?'R500 unlocked! Your cash-out amount has upgraded automatically.':availablePoints>=15000?'R150 unlocked. Save '+(25000-availablePoints).toLocaleString()+' more points to upgrade it to R500, or request R150 now.':(15000-availablePoints).toLocaleString()+' more available points to unlock R150.';
      const foot=document.createElement('small');foot.textContent='Cash-out is separate from R10, R20 and R40 vouchers. Redeemed voucher points do not count. A paid cash-out forfeits the remaining available points; lifetime points and unlocked stages stay saved.';
      details.append(tag,heading,intro,progressLabel,track,remaining,foot);cashoutSection.append(visual,details);rewardWallet.append(cashoutSection);
      const activeCashout=(data.cashouts||[]).some(c=>c.status==='pending');
      const latestRejectedCashout=(data.cashouts||[]).find(c=>c.status==='rejected');
      const cashoutTier=Number(s.available_points||0)>=25000?'R500':Number(s.available_points||0)>=15000?'R150':'locked';const cashoutPromptKey=String(s.cycle_number||1)+':'+String(latestRejectedCashout?.id||'none')+':'+cashoutTier;
      let cashoutPromptDismissed=false;try{cashoutPromptDismissed=localStorage.getItem('swifthaul-dash-cashout-dismissed')===cashoutPromptKey;}catch{}
      if(Number(s.available_points||0)>=15000&&!activeCashout&&!cashoutPromptDismissed){
        const prompt=document.createElement('div');prompt.style.cssText='padding:12px;border:1px solid #8b929b;border-radius:12px;display:grid;gap:8px';
        const promptText=document.createElement('strong');promptText.textContent=Number(s.available_points||0)>=25000?'You have reached 25,000 unused points. Your cash-out has upgraded to R500.':'You have reached 15,000 unused points and unlocked R150. Keep saving to upgrade to R500 at 25,000, or request R150 now.';prompt.append(promptText);
        const keep=document.createElement('button');keep.type='button';keep.textContent='Keep my points';keep.addEventListener('click',()=>{try{localStorage.setItem('swifthaul-dash-cashout-dismissed',cashoutPromptKey);}catch{}prompt.remove();const n=document.createElement('small');n.textContent='Your points remain available. You can request a cash-out later.';rewardWallet.append(n)});prompt.append(keep);
        const cash=document.createElement('button');cash.type='button';cash.className='primary';cash.textContent=Number(s.available_points||0)>=25000?'Request R500 cash-out':'Request R150 cash-out';cash.addEventListener('click',async()=>{cash.disabled=true;try{const accepted=await confirmRewardTerms('cashout');if(!accepted){cash.disabled=false;return;}const {error}=await window.swiftHaulSupabase.functions.invoke('customer-dash-rewards',{body:{action:'request_cashout',terms_accepted:true,terms_version:REWARD_TERMS_VERSION}});if(error)throw error;await refreshRewards();}catch{cash.disabled=false;message.textContent='Cash-out request could not be submitted. Your points have not been deducted.';}});prompt.append(cash);rewardWallet.append(prompt);
      } else if(activeCashout){const pending=document.createElement('p');pending.textContent='R'+(Number((data.cashouts||[]).find(c=>c.status==='pending')?.amount_cents||15000)/100).toFixed(0)+' cash-out request submitted. Your points are held while Admin reviews it.';rewardWallet.append(pending);}
      (data.milestones||[]).filter(m=>m.status==='redeemed'&&!m.voucher_applied_booking_waybill&&m.voucher_code).forEach(m=>{
        const ready=document.createElement('div');ready.style.cssText='display:grid;gap:5px;padding:10px;border:1px solid #8b929b;border-radius:10px';
        const label=document.createElement('strong');label.textContent='Ready to use · R'+(Number(m.reward_cents||0)/100).toFixed(0)+' off a R200+ delivery';ready.append(label);
        const code=document.createElement('code');code.textContent=m.voucher_code;ready.append(code);
        const copy=document.createElement('button');copy.type='button';copy.textContent='Copy voucher code';copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(m.voucher_code);copy.textContent='Copied';}catch{copy.textContent='Select and copy the code above';}});ready.append(copy);
        rewardWallet.append(ready);
      });
      (data.milestones||[]).filter(m=>m.voucher_applied_booking_waybill).forEach(m=>{const used=document.createElement('small');used.textContent='Voucher '+m.voucher_code+' applied to booking '+m.voucher_applied_booking_waybill;rewardWallet.append(used)});
      (data.milestones||[]).filter(m=>m.status==='approved').forEach(m=>{
        const item=document.createElement('div');item.style.cssText='display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap';
        const label=document.createElement('span');label.textContent=m.milestone_points.toLocaleString()+' points · '+(m.voucher_code||'Approved voucher');item.append(label);
        const redeem=document.createElement('button');redeem.type='button';redeem.textContent='Redeem '+m.milestone_points.toLocaleString()+' pts';redeem.addEventListener('click',async()=>{redeem.disabled=true;try{const accepted=await confirmRewardTerms('voucher');if(!accepted){redeem.disabled=false;return;}const {data,error}=await window.swiftHaulSupabase.functions.invoke('customer-dash-rewards',{body:{action:'redeem_coupon',milestone_id:m.id,terms_accepted:true,terms_version:REWARD_TERMS_VERSION}});if(error)throw error;const code=data?.result?.voucher_code;if(code)message.textContent='Voucher '+code+' issued successfully. Copy it below or enter it at booking checkout.';await refreshRewards();}catch{redeem.disabled=false;message.textContent='This voucher cannot be redeemed right now. Check your available points and terms acceptance.';}});item.append(redeem);rewardWallet.append(item);
      });
      (data.cashouts||[]).slice(0,3).forEach(c=>{
        const card=document.createElement('section');card.className='driver-dash-cashout-history';
        const heading=document.createElement('strong');
        const detail=document.createElement('p');
        const date=document.createElement('small');
        const status=String(c.status||'').toLowerCase();
        if(status==='pending'){
          heading.textContent='R'+(Number(c.amount_cents||15000)/100).toFixed(0)+' cash-out request under Admin review';
          detail.textContent='Your available points are held while the request is reviewed. They have not been deducted.';
        }else if(status==='paid'){
          heading.textContent='R'+(Number(c.amount_cents||15000)/100).toFixed(0)+' cash-out marked paid';
          detail.textContent='Your unused points were forfeited and your cash-out cycle has reset.';
        }else if(status==='rejected'){
          heading.textContent='R'+(Number(c.amount_cents||15000)/100).toFixed(0)+' cash-out request not approved';
          detail.textContent='Your unused points remain available. You can request again when eligible.';
        }else{
          heading.textContent='R150 cash-out update';
          detail.textContent='Check back for the latest status of your request.';
        }
        date.textContent='Requested '+new Date(c.requested_at).toLocaleDateString('en-ZA');
        card.append(heading,detail,date);
        if(c.admin_note){const note=document.createElement('small');note.textContent='Admin note: '+c.admin_note;card.append(note);}
        rewardWallet.append(card);
      });}catch{rewardProgress.textContent='Rewards need an internet connection. You can still play for fun.';rewardFill.style.width='0%';rewardBest.textContent='Account best score temporarily unavailable';rewardHistory.textContent='Reconnect to load your reward history.';gameBoostShop.hidden=true;gameBoostLocked.hidden=false;gameBoostLocked.textContent='Reconnect to check your Game Boost balance and unlock the shop.';gameBoostBalance.textContent='Balance unavailable offline.';gameBoostStatus.textContent='Offline play remains available, but Game Boost Points cannot be earned or spent until you reconnect.';}
  }
  refreshRewards();
  document.addEventListener('account-ready',refreshRewards);document.addEventListener('account-cleared',refreshRewards);document.addEventListener('swifthaul:refresh-dash-rewards',refreshRewards);
  const lanes=[76,180,284]; let lane=1, score=0, seconds=60, running=false, items=[], lastSpawn=0, frame=0, raf=0, lastTime=0;
  let runStartedAt=0;
  let best=0; try{best=Number(localStorage.getItem('swifthaul-driver-dash-best')||0)}catch{}
  bestEl.textContent=best;
  function saveBestIfNeeded(){
    if(score<=best)return;
    best=score;bestEl.textContent=String(best);
    try{localStorage.setItem('swifthaul-driver-dash-best',String(best));}catch{}
  }
  function draw(){
    ctx.clearRect(0,0,360,480);
    ctx.fillStyle='#222a33';ctx.fillRect(0,0,360,480);
    ctx.fillStyle='#303a45';ctx.fillRect(26,0,308,480);
    ctx.strokeStyle='#7e8996';ctx.lineWidth=3;ctx.setLineDash([22,20]);
    ctx.beginPath();ctx.moveTo(128,0);ctx.lineTo(128,480);ctx.moveTo(232,0);ctx.lineTo(232,480);ctx.stroke();ctx.setLineDash([]);
    items.forEach(o=>{ctx.font=o.type==='tree'?'30px sans-serif':'26px sans-serif';ctx.textAlign='center';const glyph=o.type==='parcel'?'📦':o.type==='coin'?'🪙':o.type==='car'?'🚗':o.type==='tree'?'🌳':'🚧';ctx.fillText(glyph,lanes[o.lane],o.y)});
    ctx.font='38px sans-serif';ctx.textAlign='center';ctx.fillText('🚚',lanes[lane],410);
    ctx.fillStyle='#f4f6f8';ctx.font='12px system-ui';ctx.fillText('SWIFTHAUL DELIVERY RUN',180,24);
  }
  async function endGame(){
    running=false;runHasEnded=true;document.dispatchEvent(new CustomEvent('swifthaul:dash-game-state',{detail:{active:false,visible:true}}));cancelAnimationFrame(raf);startBtn.textContent='Play again';renderGameBoostActions();
    message.textContent='Run complete! You collected '+score+' parcel points.'+(score>best?' New personal best!':'');
    saveBestIfNeeded();
    let streakBonus=0, milestoneEarned=false, rewardPoints=0, rewardSaved=false;
    if(rewardEligible&&rewardRoundId&&!rewardSubmitting){
      rewardSubmitting=true;
      try{
        const {data,error}=await window.swiftHaulSupabase.functions.invoke('customer-dash-rewards',{body:{action:'submit_round',round_id:rewardRoundId,score:eligibleScore}});
        if(error)throw error;
        const summary=data?.summary||{};
        rewardPoints=Number(summary.points_credited||0);
        streakBonus=Number(summary.streak_bonus_points||0);
        const previousMilestoneIds=new Set((rewardSummary?.milestones||[]).map(m=>m.id));
        await refreshRewards({announceNew:true,previousMilestoneIds});
        milestoneEarned=(rewardSummary?.milestones||[]).some(m=>!previousMilestoneIds.has(m.id)&&[1000,2500,5000].includes(Number(m.milestone_points)));
        rewardSaved=true;
      }catch{message.textContent+=' Reward points could not be submitted; this run will not count.';}
      finally{rewardSubmitting=false;rewardRoundId=null;rewardEligible=false;}
    }
    if(rewardSaved){
      for(let remaining=10;remaining>0;remaining--){
        const countedPoints=Math.floor(rewardPoints*(11-remaining)/10);message.textContent='Counting your Dash Rewards… '+countedPoints.toLocaleString()+' / '+rewardPoints.toLocaleString()+' points · '+remaining+'s remaining'+(streakBonus>0?' · includes +'+streakBonus+' streak bonus':'');
        await new Promise(resolve=>setTimeout(resolve,1000));
      }
      message.textContent='Your round is complete. '+rewardPoints.toLocaleString()+' Dash Rewards points have been saved.';
      if(signedInCustomer())document.dispatchEvent(new CustomEvent('swifthaul:dash-round-end'));
      if(signedInCustomer()&&(streakBonus>0||milestoneEarned))document.dispatchEvent(new CustomEvent('swifthaul:dash-milestone-reward'));
    }
    draw();
  }
  function tick(now){
    if(!running)return;
    const dt=Math.min(40,now-lastTime||16);lastTime=now;frame=Math.min(60000,Date.now()-runStartedAt);
    if(frame-lastSpawn>(currentStage>=4?390:currentStage>=3?450:currentStage>=2?540:650)){const roll=Math.random();let type='parcel';if(currentStage===1){type=roll<.72?'parcel':'cone';}else if(currentStage===2){type=roll<.48?'parcel':roll<.68?'coin':roll<.86?'car':'cone';}else if(currentStage===3){type=roll<.42?'parcel':roll<.62?'coin':roll<.84?'car':'tree';}else{type=roll<.34?'parcel':roll<.54?'coin':roll<.79?'car':roll<.9?'tree':'cone';}items.push({lane:Math.floor(Math.random()*3),y:-20,type});lastSpawn=frame}
    items.forEach(o=>o.y+=dt*(currentStage>=4?.36:currentStage>=3?.32:currentStage>=2?.27:.23));
    const hit=items.find(o=>o.y>375&&o.y<445&&o.lane===lane);
    if(hit){if(hit.type==='parcel'){score+=10;eligibleScore+=10;scoreEl.textContent=score;saveBestIfNeeded();items=items.filter(x=>x!==hit)}else if(hit.type==='coin'){score+=20;eligibleScore+=20;scoreEl.textContent=score;saveBestIfNeeded();items=items.filter(x=>x!==hit)}else{const before={score,eligibleScore,seconds};score=Math.max(0,score-20);eligibleScore=Math.max(0,eligibleScore-20);scoreEl.textContent=score;if(hit.type!=='car'){seconds=Math.max(0,seconds-3);timeEl.textContent=seconds;}items=items.filter(x=>x!==hit);if(!extraLifeUsed){pendingCollisionRestore=before;gameBoostStatus.textContent='You had a collision. Use 100 Game Boost Points for one extra life this run.';renderGameBoostActions();}message.textContent=hit.type==='car'?'Traffic collision! −20 points.':'You hit an obstacle! −20 points and 3 seconds.'}}
    items=items.filter(o=>o.y<510);
    if(frame>=60000){endGame();return}
    timeEl.textContent=Math.max(0,Math.ceil((60000-frame)/1000));
    draw();raf=requestAnimationFrame(tick);
  }
  async function start(){cancelAnimationFrame(raf);rewardRoundId=null;rewardEligible=false;if(signedInCustomer()){if(!rewardSummary)await refreshRewards();try{const {data,error}=await window.swiftHaulSupabase.functions.invoke('customer-dash-rewards',{body:{action:'start_round'}});if(error)throw error;rewardRoundId=data.round_id;rewardEligible=true;}catch{message.textContent='Rewards connection unavailable — this run is for fun only.';}}currentStage=(lifetimeRewardPoints>=15000?4:lifetimeRewardPoints>=10000?3:lifetimeRewardPoints>=5000?2:1);runStartedAt=Date.now();extraLifeUsed=false;pendingCollisionRestore=null;continueUsed=false;stageSkipUsed=false;runHasEnded=false;lane=1;score=0;eligibleScore=0;seconds=60;frame=0;lastSpawn=0;lastTime=0;items=[];scoreEl.textContent='0';timeEl.textContent='60';running=true;renderGameBoostActions();document.dispatchEvent(new CustomEvent('swifthaul:dash-game-state',{detail:{active:true,visible:true}}));startBtn.textContent='Restart';const stageNames=['Rookie Driver','City Driver','Highway Pro','SwiftHaul Legend'];message.textContent='Stage '+currentStage+' · '+stageNames[currentStage-1]+'. '+(currentStage===1?'Collect parcels and avoid cones.':currentStage===2?'Traffic is entering the road. Collect coins for +20 points.':'Heavy traffic ahead. Collect coins for +20 points and avoid collisions.');raf=requestAnimationFrame(tick)}
  function move(dir){if(running)lane=Math.max(0,Math.min(2,lane+dir))}
  overlay.querySelector('[data-dash-left]').addEventListener('click',()=>move(-1));
  overlay.querySelector('[data-dash-right]').addEventListener('click',()=>move(1));
  startBtn.addEventListener('click',()=>{void start()});
  function close(){running=false;document.dispatchEvent(new CustomEvent('swifthaul:dash-game-state',{detail:{active:false,visible:false}}));cancelAnimationFrame(raf);overlay.hidden=true;overlay.classList.remove('driver-dash-immersive','driver-dash-minimized');infoPanel.hidden=true;menuToggle.setAttribute('aria-expanded','false');menuToggle.querySelector('span').textContent='⌄';document.body.classList.remove('driver-dash-open');if(document.fullscreenElement===overlay&&document.exitFullscreen){document.exitFullscreen().catch(()=>{});}launch.focus()}
  overlay.querySelector('.driver-dash-close').addEventListener('click',close);
  const infoPanel=overlay.querySelector('#driver-dash-info');
  const menuToggle=overlay.querySelector('.driver-dash-menu-toggle');
  menuToggle.addEventListener('click',()=>{const open=infoPanel.hidden;infoPanel.hidden=!open;menuToggle.setAttribute('aria-expanded',String(open));menuToggle.querySelector('span').textContent=open?'⌃':'⌄';if(open)overlay.querySelector('.driver-dash-info-close').focus();});
  const minimizeButton=overlay.querySelector('.driver-dash-minimize');
  function leaveGameVisible(){overlay.hidden=true;overlay.classList.remove('driver-dash-immersive','driver-dash-minimized');infoPanel.hidden=true;menuToggle.setAttribute('aria-expanded','false');menuToggle.querySelector('span').textContent='⌄';document.body.classList.remove('driver-dash-open');if(document.fullscreenElement&&document.exitFullscreen){document.exitFullscreen().catch(()=>{});}launch.focus();}
  minimizeButton.addEventListener('click',()=>{running=false;document.dispatchEvent(new CustomEvent('swifthaul:dash-game-state',{detail:{active:false,visible:false}}));cancelAnimationFrame(raf);leaveGameVisible();});
  overlay.querySelector('.driver-dash-info-close').addEventListener('click',()=>{infoPanel.hidden=true;menuToggle.setAttribute('aria-expanded','false');menuToggle.querySelector('span').textContent='⌄';menuToggle.focus();});
  launch.addEventListener('click',()=>{document.dispatchEvent(new CustomEvent('swifthaul:dash-game-state',{detail:{active:false,visible:true}}));overlay.hidden=false;overlay.classList.add('driver-dash-immersive');overlay.classList.remove('driver-dash-minimized');infoPanel.hidden=true;menuToggle.setAttribute('aria-expanded','false');menuToggle.querySelector('span').textContent='⌄';minimizeButton.textContent='−';document.body.classList.add('driver-dash-open');draw();overlay.querySelector('.driver-dash-close').focus();if(overlay.requestFullscreen){overlay.requestFullscreen().catch(()=>{});}});
  document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&!overlay.hidden)overlay.classList.add('driver-dash-immersive');});
  overlay.addEventListener('click',e=>{if(e.target===overlay)close()});
  document.addEventListener('keydown',e=>{if(overlay.hidden)return;if(e.key==='Escape')close();if(e.key==='ArrowLeft')move(-1);if(e.key==='ArrowRight')move(1)});
  let startX=null;canvas.addEventListener('touchstart',e=>{startX=e.touches[0].clientX},{passive:true});
  canvas.addEventListener('touchend',e=>{if(startX===null)return;const dx=e.changedTouches[0].clientX-startX;if(Math.abs(dx)>18)move(dx<0?-1:1);startX=null},{passive:true});
  const launchHint = launch.querySelector('small');
  window.addEventListener('swifthaul:no-drivers',()=>{launch.hidden=false;if(launchHint)launchHint.textContent='No drivers showing nearby? Play a quick delivery run while you wait.'});
  window.addEventListener('swifthaul:drivers-available',()=>{launch.hidden=false;if(launchHint)launchHint.textContent='Take a quick delivery run while you explore SwiftHaul.'});
  return true;
  }
  if (!boot()) {
    const observer = new MutationObserver(() => {
      if (boot()) observer.disconnect();
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }
})();