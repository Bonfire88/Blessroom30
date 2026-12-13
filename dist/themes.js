(function(root){
  // Gradients selected from the user's Telegram Desktop/script.js BG_THEMES.
  const items=[
    {id:'midnight-bloom',name:'Midnight Bloom',css:'linear-gradient(135deg,#2b5876 0%,#4e4376 100%)'},
    {id:'deep-forest',name:'Тёмный лес',css:'linear-gradient(135deg,#05130f 0%,#0f3b2e 52%,#04110c 100%)'},
    {id:'wine-cellar',name:'Бордо',css:'linear-gradient(135deg,#17070d 0%,#4b1028 54%,#0d0508 100%)'},
    {id:'arctic-depth',name:'Арктическая глубина',css:'linear-gradient(135deg,#03070d 0%,#0a2436 36%,#14525d 68%,#050b10 100%)'},
    {id:'premium-dark',name:'Premium Dark',css:'linear-gradient(135deg,#434343 0%,#000000 100%)'},
    {id:'amber-night',name:'Тёмный янтарь',css:'linear-gradient(135deg,#130d05 0%,#4a3210 52%,#090704 100%)'},
    {id:'winter',name:'Зимняя',css:'linear-gradient(150deg,#382a1e 0%,#25271f 100%)'}
  ];
  const resolve=id=>items.find(item=>item.id===id)||items[0];
  const api={items,resolve};if(typeof module!=='undefined')module.exports=api;else root.GridThemes=api;
})(typeof window==='undefined'?globalThis:window);
