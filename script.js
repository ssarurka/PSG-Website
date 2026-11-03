document.documentElement.classList.add('js');
(function(){
  var b=document.getElementById('burger'),n=document.getElementById('nav');
  if(b){b.addEventListener('click',function(){var o=n.classList.toggle('open');b.setAttribute('aria-expanded',o);});}
  document.querySelectorAll('.dd>button').forEach(function(x){x.addEventListener('click',function(){x.parentElement.classList.toggle('open');});});
  var els=document.querySelectorAll('.reveal');
  if('IntersectionObserver' in window){
    var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target);}});},{threshold:.12});
    els.forEach(function(e){io.observe(e);});
  } else {els.forEach(function(e){e.classList.add('in');});}
  var s=document.getElementById('swap');
  if(s && !window.matchMedia('(prefers-reduced-motion: reduce)').matches){
    var w=['Voice','Needs','Campus','Experience','Future'],i=0;
    setInterval(function(){s.classList.add('out');setTimeout(function(){i=(i+1)%w.length;s.textContent=w[i];s.classList.remove('out');},350);},2400);
  }
})();
