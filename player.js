const reel = new URLSearchParams(location.search).get('cut')==='talks';
const interview=[
  {id:'5Yet2FRc3k4',start:0,end:13,label:'Introducing Blockwave Labs',source:'Money Today'},
  {id:'5Yet2FRc3k4',start:119,end:137,label:'Why we build financial tools',source:'Money Today'},
  {id:'5Yet2FRc3k4',start:162,end:190,label:'Making assets easier to use',source:'Money Today'}
];
const talks=[
  {id:'5Yet2FRc3k4',start:0,end:13,label:'Introducing Blockwave Labs',source:'Money Today'},
  {id:'F6gO2MgKOd8',start:5,end:19,label:'Liquid staking derivatives',source:'BLPAS · 2023'},
  {id:'_vc6R6Rbqkk',start:2245,end:2277,label:'The original NEXTON on TON',source:'BLPAS · 2024'}
];
const clips = reel ? talks : interview;
document.getElementById(reel?'talks':'intro').setAttribute('aria-current','page');
document.getElementById('note').textContent=reel?'Three archival excerpts, including two recorded talks.':'Three on-camera excerpts from a Money Today interview.';
const stamp=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
let elapsed=0;
document.querySelectorAll('button[data-index]').forEach((b,i)=>{
 const c=clips[i];
 b.querySelector('time').textContent=stamp(elapsed);
 b.querySelector('strong').textContent=c.label;
 b.querySelector('small').textContent=c.source+' · '+(c.end-c.start)+'s';
 elapsed+=c.end-c.start;
 const link=b.nextElementSibling;
 link.href='https://www.youtube.com/watch?v='+c.id+'&t='+c.start+'s';
 link.setAttribute('aria-label','Open original for '+c.label+' on YouTube at '+stamp(c.start));
});



(() => {
  'use strict';
  function init() {
    const $ = id => document.getElementById(id);
    const play = $('play'), restart = $('restart'), clock = $('clock'), status = $('status');
    const buttons = Array.from(document.querySelectorAll('button[data-index]'));
    const offsets = [0];
    for (const c of clips) {
      if (!/^[A-Za-z0-9_-]{11}$/.test(c.id) || !Number.isInteger(c.start) ||
          !Number.isInteger(c.end) || c.start < 0 || c.end <= c.start) {
        status.textContent = 'Check the video IDs and clip times.';
        play.disabled = restart.disabled = true;
        return;
      }
      offsets.push(offsets[offsets.length - 1] + c.end - c.start);
    }
    const stamp = s => [Math.floor(s / 60), Math.floor(s % 60)].map(n => String(n).padStart(2,'0')).join(':');
    const total = stamp(offsets[clips.length]);
    let player, ready = false, index = 0, running = false, finished = false;
    let armed = false, failed = false, requested = false, timeout, rewindAfter = 0;

    function say(message, link = false) {
      status.textContent = message;
      if (link) {
        const c = clips[index], a = document.createElement('a');
        a.href = 'https://www.youtube.com/watch?v=' + c.id + '&t=' + c.start + 's';
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = 'Open on YouTube';
        status.append(' ', a);
      }
    }
    function display(elapsed = 0) {
      const text = stamp(offsets[index] + elapsed) + ' / ' + total;
      if (clock.textContent !== text) clock.textContent = text;
    }
    function highlight() {
      for (const b of buttons) {
        if (Number(b.dataset.index) === index) b.setAttribute('aria-current','true');
        else b.removeAttribute('aria-current');
      }
      display();
    }
    function label() {
      play.disabled = restart.disabled = !ready;
      play.textContent = finished ? 'Replay' : running ? 'Pause' : failed ? 'Retry' : 'Play';
      restart.textContent = 'Restart';
    }
    function cancelWait() {
      clearTimeout(timeout);
      requested = false;
    }
    function error() {
      cancelWait();
      failed = true;
      running = armed = false;
      label();
      say('This video could not play here. Select another clip or open the original.', true);
    }
    function manual() {
      if (!requested || running) return;
      cancelWait();
      label();
      say('If loading stalls, press Play in the frame or open the original.', true);
    }
    function waitForPlay() {
      cancelWait();
      requested = true;
      timeout = setTimeout(manual, 12000);
    }
    function select(next, startNow) {
      if (!Number.isInteger(next) || !clips[next]) return;
      cancelWait();
      index = next;
      running = armed = finished = failed = false;
      rewindAfter = 0;
      highlight();
      label();
      if (!ready) {
        say('Waiting for the YouTube player.', true);
        return;
      }
      const c = clips[index];
      const spec = {videoId:c.id, startSeconds:c.start, endSeconds:c.end};
      try {
        if (startNow) {
          say('Loading clip ' + (index + 1) + '…');
          waitForPlay();
          player.loadVideoById(spec);
        } else {
          player.cueVideoById(spec);
          say('Press Play or use the YouTube controls.');
        }
      } catch { error(); }
    }
    function current() {
      const id = player.getVideoData?.()?.video_id;
      return !id || id === clips[index].id;
    }
    function advance() {
      if (!armed || finished) return;
      armed = running = false;
      if (index + 1 < clips.length) return select(index + 1, true);
      cancelWait();
      finished = true;
      display(clips[index].end - clips[index].start);
      label();
      say('End of the selection.');
      if (player.getPlayerState() === 1) player.pauseVideo();
    }
    function tick() {
      if (!ready || finished || failed || !current()) return;
      const state = player.getPlayerState();
      if (state === 0 && armed) return advance();
      if (state !== 1 || !running) return;
      const c = clips[index], now = player.getCurrentTime();
      if (!Number.isFinite(now)) return;
      if (now >= c.end) return advance();
      if (now < c.start - 0.35 && Date.now() >= rewindAfter) {
        rewindAfter = Date.now() + 1800;
        player.seekTo(c.start, true);
      }
      display(Math.max(0, now - c.start));
    }
    function stateChanged(e) {
      if (!ready || !current()) return;
      if (e.data === 1) {
        cancelWait();
        running = armed = true;
        failed = finished = false;
        label();
        say('Playing clip ' + (index + 1) + ' of ' + clips.length + '.');
        tick();
      } else if (e.data === 0) {
        advance();
      } else if (e.data === 2 && !finished && !failed && armed) {
        running = false;
        label();
        say('Paused.');
      }
    }
    play.addEventListener('click', () => {
      if (!ready) return;
      if (finished) return select(0, true);
      if (failed || !current()) return select(index, true);
      if (running) {
        player.pauseVideo();
      } else {
        waitForPlay();
        player.playVideo();
      }
    });
    restart.addEventListener('click', () => select(0, true));
    for (const b of buttons) b.addEventListener('click', () => select(Number(b.dataset.index), ready));
    label();
    highlight();
    say('Loading the YouTube player…');
    const apiTimeout = setTimeout(() => { if (!ready) error(); }, 15000);
    function mount() {
      if (player) return;
      const c = clips[index];
      const vars = {autoplay:0, controls:1, playsinline:1, start:c.start, end:c.end};
      if (/^https?:$/.test(location.protocol)) vars.origin = location.origin;
      try {
        const noAccount = new URLSearchParams(location.search).get('guest')==='1';
        if(noAccount && 'credentialless' in HTMLIFrameElement.prototype){
          const iframe=document.createElement('iframe');
          iframe.id='player';
          iframe.title='YouTube video player';
          iframe.credentialless=true;
          iframe.referrerPolicy='strict-origin-when-cross-origin';
          iframe.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';
          iframe.allowFullscreen=true;
          const url=new URL('https://www.youtube.com/embed/'+c.id);
          url.search=new URLSearchParams({...vars,enablejsapi:1}).toString();
          iframe.src=url.href;
          $('player').replaceWith(iframe);
          document.querySelectorAll('nav a').forEach(a=>{
            const link=new URL(a.href);
            link.searchParams.set('guest','1');
            a.href=link.href;
          });
          $('note').append(' Using a fresh player session.');
        }
        player = new window.YT.Player('player', {
          width:'100%', height:'100%', videoId:c.id, playerVars:vars,
          events:{
            onReady(e) {
              clearTimeout(apiTimeout);
              player = e.target;
              ready = true;
              failed = false;
              label();
              if (clips[index] !== c) select(index, false);
              else say('Press Play or use the YouTube controls.');
              setInterval(tick, 150);
            },
            onStateChange:stateChanged, onAutoplayBlocked:manual, onError:error
          }
        });
      } catch { error(); }
    }
    if (window.YT?.Player) mount();
    else {
      window.onYouTubeIframeAPIReady = mount;
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = error;
      document.head.append(script);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();
