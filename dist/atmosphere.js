(() => {
  const canvas = document.getElementById('snow');
  if (!canvas) return;
  const context = canvas.getContext('2d');
  if (!context) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let width=0,height=0,flakes=[],frame=0,last=0,busy=false;
  function resize(){
    width=innerWidth;height=innerHeight;
    const scale=Math.min(devicePixelRatio||1,1.5);
    canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);
    context.setTransform(scale,0,0,scale,0,0);
    flakes=Array.from({length:width<600?23:48},()=>({x:Math.random()*width,y:Math.random()*height,size:Math.random()<.8?1.5:2.5,speed:9+Math.random()*18,drift:Math.random()*Math.PI*2,opacity:.12+Math.random()*.42}));
  }
  function draw(now){
    frame=requestAnimationFrame(draw);
    if(now-last<33)return;
    const dt=last?Math.min((now-last)/1000,.08):0;last=now;
    context.clearRect(0,0,width,height);
    for(const flake of flakes){
      flake.y+=flake.speed*dt;flake.x+=Math.sin(now/5000+flake.drift)*5*dt;
      if(flake.y>height+3){flake.y=-3;flake.x=Math.random()*width;}
      context.fillStyle=`rgba(255,239,208,${flake.opacity})`;
      context.fillRect(Math.round(flake.x),Math.round(flake.y),flake.size,flake.size);
    }
  }
  function resume(){cancelAnimationFrame(frame);last=0;if(!document.hidden&&!reduced.matches&&!busy)frame=requestAnimationFrame(draw);else context.clearRect(0,0,width,height);}
  document.addEventListener('blessroom-motion',event=>{busy=event.detail;resume();});
  resize();resume();window.addEventListener('resize',resize,{passive:true});
  document.addEventListener('visibilitychange',resume);reduced.addEventListener('change',resume);
})();
