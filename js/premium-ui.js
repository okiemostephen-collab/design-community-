/* Steve Connect premium UI behavior fixes.
   Kept separate from app.js so the main application logic remains easy to audit. */
(function(){
  "use strict";
  function installProjectOpenGuard(){
    if(typeof window.openProject!=="function"||window.openProject.__scGuarded)return;
    const originalOpenProject=window.openProject;
    const guardedOpenProject=async function(project,taskId){
      const workspace=document.getElementById("projectWorkspace");
      const browse=document.getElementById("projectBrowse");
      const message=document.getElementById("workspaceMessage");
      try{
        if(!project||!project.id)throw new Error("This project link is missing its project ID.");
        if(typeof supabaseClient==="undefined"||!supabaseClient)throw new Error("Your session is not ready. Please sign in again and reopen the project.");
        const {data,error}=await supabaseClient.from("projects")
          .select("id,title,description,owner_id").eq("id",project.id).maybeSingle();
        if(error)throw error;
        if(!data)throw new Error("This project is unavailable or your account does not have access.");
        if(workspace)workspace.hidden=false;
        if(browse)browse.hidden=true;
        if(message){message.textContent="Opening project workspace…";message.className="message";}
        await originalOpenProject(data,taskId||null);
        if(workspace&&workspace.hidden)throw new Error("The project workspace did not open. Please try again.");
      }catch(error){
        if(workspace)workspace.hidden=true;
        if(browse)browse.hidden=false;
        if(message){message.textContent="Could not open this project: "+(error?.message||"Please try again.");message.className="message";}
        console.error("Steve Connect project open failed:",error);
      }
    };
    guardedOpenProject.__scGuarded=true;
    window.openProject=guardedOpenProject;
  }
  function wireNavigation(){
    document.addEventListener("click",function(event){
      const button=event.target.closest("[data-go-view]");
      if(!button)return;
      const view=button.dataset.goView;
      if(typeof window.switchView==="function")window.switchView(view);
    });
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",function(){installProjectOpenGuard();wireNavigation();});
  else{installProjectOpenGuard();wireNavigation();}
})();
