const APP_TITLE="Steve Connect";
self.addEventListener("push",event=>{
  let data={title:APP_TITLE,body:"You have a new update.",url:"./"};
  try{if(event.data)data={...data,...event.data.json()};}catch(_){}
  event.waitUntil(self.registration.showNotification(data.title||APP_TITLE,{
    body:data.body||"You have a new update.",
    icon:"./icons/icon.svg",
    badge:"./icons/icon.svg",
    data:{url:data.url||"./"},
    tag:data.tag||"steve-connect-update",
    renotify:false
  }));
});
self.addEventListener("notificationclick",event=>{
  event.notification.close();
  const target=new URL(event.notification.data?.url||"./",self.location.href).href;
  event.waitUntil(self.clients.matchAll({type:"window",includeUncontrolled:true}).then(list=>{
    for(const client of list){if(client.url.startsWith(self.location.origin)){client.navigate(target);return client.focus();}}
    return self.clients.openWindow(target);
  }));
});
self.addEventListener("install",event=>self.skipWaiting());
self.addEventListener("activate",event=>event.waitUntil(self.clients.claim()));