import { RUNTIME_HTTP_OK } from "@/services/generatedConstants";;
/**
 * check if we can access the url without or with regular CORS settings
 * return false on cors error or other error
 */
import { UserStore } from "@/services/UserStore";
import { DEVPROXY } from "@/services/GlobalDefs";
const userStore = UserStore();


export default async (
  url: string,
  type = "csv",
  proxy = false,
  geoCheck = false
) => {
  console.log("test fetch:", type, proxy, geoCheck);
  const hdrs = new Headers();
  /*
    myHeaders.append('Content-Type', 'application/json');
    myHeaders.append('Authorization', '1234abcd');
    */
  let options: any;
  if (proxy) {
    if (userStore.exists()) {
      const token = await userStore.getToken()
      hdrs.append("Authorization", "Bearer " + token);
      hdrs.append("Content-Type", "application/json");
      options = {
        method: "POST",
        body: JSON.stringify({
          url: url,
          type: type,
        }),
        headers: hdrs,
      };
      if (window.location.hostname.includes("localhost"))
        url = DEVPROXY + "/php/corsProxyExec2.php";
      else url = "/php/corsProxyExec2.php";
    } else {
      return { success: false, status: "No token" };
    }
  } else {
    options = {
      method: "GET", // *GET, POST, PUT, DELETE, etc.
      mode: "cors" as RequestMode, // no-cors, *cors, same-origin
      cache: "no-cache" as RequestCache, // *default, no-cache, reload, force-cache, only-if-cached
      //credentials: "same-origin", // include, *same-origin, omit
      headers: hdrs,
      redirect: "follow" as RequestRedirect, // manual, *follow, error
    };
  }
  try {
    const r = await fetch(url, options);
    console.log("Status:", r.status);
    if (r.status !== RUNTIME_HTTP_OK) return { success: false, status: r.text() };
    // we have a type already set int he reques
    // let type = "json"
    // separate type handling
    const mime = await r.headers.get("Content-Type");
    console.log("hdrs:", mime);
    let data;
    switch (type) {
      case "json":
        // raw bytes so the loader can decode (UTF-8 strict -> windows-1252
        // fallback) before JSON.parse; r.json() would hardcode UTF-8 and
        // lose the fallback
        data = await r.arrayBuffer();
        break;
      case "xls":
        // https://stackoverflow.com/questions/56151816/how-to-load-and-parse-xlsx-file-using-fetch-api-and-xlsx-library
        data = await r.arrayBuffer();
        break;
      case "text":
        // raw bytes so the loader can decode (UTF-8 strict -> windows-1252
        // fallback); r.text() would hardcode UTF-8 and lose the fallback
        data = await r.arrayBuffer();
        break;
      case "csv":
        // raw bytes so the loader can decode (UTF-8 strict -> windows-1252
        // fallback — latin-1 portal CSVs carry umlaut column names);
        // r.text() would hardcode UTF-8 and lose the fallback
        data = await r.arrayBuffer();
        break;
    }
    // check if we had had a proxy access
    const result: any = { success: true, status: type, data: data, mime: mime };
    if (proxy) {
      result.url = url;
    }
    console.log("Returning",result)
    return result;
  } catch (e) {
    console.log("Failed:", e);
    return { success: false, status: String(e) };
  }
};
