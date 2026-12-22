import { DATA_AGENT_REPLY_CUT, DATA_AGENT_TASKS_BOUND, DATA_AGENT_TASK_CUT } from "@/services/generatedConstants";;
// store for source node items

import { defineStore } from "pinia"
;
import * as jose from 'jose'
import { PreFixes } from "@/services/GlobalDefs";
import { storyScalar, storyScalarList } from "@/services/StringUtils";

// -------- language
export enum Langs {
  DE = "de",
  EN = "en",
}

export interface Language {
  lang: Langs;
}

// -------- theme
export enum Modes {
  Dark = 1,
  Light = 0,
}

export interface Theme {
  theme: Modes;
}

// all together 
export interface UserInfo {
  token: string; // token
  key: string; // public key
  dark?: Modes;
  lang?: Langs;
  title?: string;
  author?: string;
  email?: string;
  link?: string;
  date?: string;
  tags?: string[];
  category?: string;
  text?: string;
  consent?: boolean
  fullsize?: boolean
  expert?: boolean
  starter?: string // calling a story
  storyLoading?: boolean
  flowrdy?: boolean // flow has been loaded
  flowIds?: string[] // flow ids,
  appId?:string
  agentTasks?: string[] // the user's agent queries of THIS session/story
  agentReplies?: string[] // the assistant's TEXTUAL model output (no cards/chips/plan envelobes)
}

const clr = {
  token: "",
  key: "",
  role: "user",
  dark: Modes.Light,
  lang: Langs.DE,
  title: "",
  author: "",
  email: "",
  link: "",
  date: "",
  tags: [] as string[],
  category: "",
  text: "",
  consent: false,
  fullsize: true,
  expert: false,
  starter: "",
  storyLoading: false,
  flowrdy: false,
  flowIds: [] as string[],
  agentTasks: [] as string[],
  agentReplies: [] as string[],
};

export const UserStore = defineStore({
  id: "userstore",
  state: () => JSON.parse(JSON.stringify(clr)),
  actions: {
    clear() {
      console.log("clear user");
      const clr1 = JSON.parse(JSON.stringify(clr)) // copy
      this.token = clr1.token;
      this.key = clr1.key;
      this.dark = clr1.dark;
      this.lang = clr1.lang;
      this.consent = clr1.consent;
      this.fullsize = clr1.fullsize;
      this.expert = clr1.expert;
      this.starter = clr1.starter;
      this.flowrdy = clr1.flowrdy;
      this.flowIds = clr1.flowIds;
      this.appId = self.crypto.randomUUID();
      this.storyLoading = clr1.storyLoading;
      this.agentTasks = []; // session-shaped: no agent tasks without a live session
      this.agentReplies = [];
      this.clearStory()
      //self.crypto.randomUUID().then(value => this.appId = value);

    },
    // story (agent assistance): the user queries of the session go into the
    // story as agentTasks (list), the assistant's textual answers into
    // agentReplies (same caps; reset on app load / project erase / login)
    addAgentTask(q = "") {
      const s = String(q ?? "").trim();
      if (s === "") return;
      if (!Array.isArray(this.agentTasks)) this.agentTasks = [];
      this.agentTasks.push(s.slice(0, DATA_AGENT_TASK_CUT)); // query bound: stories stay small
      if (this.agentTasks.length > DATA_AGENT_TASKS_BOUND) {
        this.agentTasks.splice(0, this.agentTasks.length - 50);
      }
    },
    addAgentReply(text = "") {
      // model OUTPUT for the story editor: plain text only — the chat loop
      // passes already-extracted reply text (no cards/plan/trace payloads).
      // 4000 chars: the print must show the FULL assistant text — the old
      // 800-char bound clipped the weekly-report summaries mid-sentence
      // (owner report 2026-12-16)
      const s = String(text ?? "").trim();
      if (s === "") return;
      if (!Array.isArray(this.agentReplies)) this.agentReplies = [];
      this.agentReplies.push(s.slice(0, DATA_AGENT_REPLY_CUT)); // reply bound: stories stay small
      if (this.agentReplies.length > DATA_AGENT_TASKS_BOUND) {
        this.agentReplies.splice(0, this.agentReplies.length - 50);
      }
    },
    resetAgentTasks() {
      this.agentTasks = [];
      this.agentReplies = [];
    },
    clearStory() {
      console.log("clear story");
      const clr1 = JSON.parse(JSON.stringify(clr)) // copy
      this.title = clr1.title;
      this.author = clr1.author;
      this.email = clr1.email;
      this.link = clr1.link;
      this.date = clr1.date;
      this.category = clr1.category;
      this.tags = clr1.tags;
      this.text = clr1.text;
    },
    logout() {
      // sign out: drop the persisted session and the in-memory state
      console.log("logout");
      localStorage.removeItem(PreFixes.LSTOKPREFIX);
      localStorage.removeItem(PreFixes.LSKEYPREFIX);
      localStorage.removeItem(PreFixes.LSLOCPREFIX);
      this.clear();
      this.role = "user";
    },
    async setToken(tok = clr.token, key = clr.key) {
      console.log("set tok",tok,key)
      const ok = await this.jwtVerify(tok,key)
      if (ok) {
        this.token = tok
        this.key = key
        await localStorage.setItem(PreFixes.LSTOKPREFIX,tok)
        await localStorage.setItem(PreFixes.LSKEYPREFIX,key)
        const loc = window.location.hostname
        await localStorage.setItem(PreFixes.LSLOCPREFIX,loc)
        console.log("LS set")
        this.resetAgentTasks(); // new login boundary: fresh story tasks
      }
    },
    setLang(lang = clr.lang) {
      this.lang = lang;
    },
    setDark(dark = clr.dark) {
      this.dark = dark;
    },
    // category/tags arrive as scalars from the story editor; legacy persisted
    // state and legacy design JSONs may still carry VaSelect option objects
    // ({text, value}) — normalise at the boundary so export/print never see
    // "[object Object]" (owner PDF 2026-12-17)
    setCategory(cat = "") {
      this.category = storyScalar(cat);
    },
    setTags(tags: string[] = []) {
      this.tags = storyScalarList(tags);
    },
    setText(text = "") {
      this.text = text;
    },
    setTitle(title = "") {
      this.title = title;
    },
    setAuthor(author = "") {
      this.author = author;
    },
    setEmail(email = "") {
      this.email = email;
    },
    setLink(link = "") {
      this.link = link;
    },
    setDate(dt = "") {
      this.date = dt;
    },
    setConsent(c:boolean) {
      this.consent = c;
    },
    setFullsize(f:boolean) {
      this.fullsize = f;
    },
    setExpert(x:boolean) {
      this.expert = x;
    },
    setStarter(s:string) {
      this.starter = s;
    },
    setStoryLoading(s = false) {
      this.storyLoading = s;
    },
    setFlowrdy(s = false) {
      this.flowrdy = s
    },
    addFlowid(s = "") {
      this.flowIds.push(s)
    },
    clrFlowid(s = "") {
      this.flowIds = [] as string[]
    },
    // jwt verify ...
    async jwtVerify(token:string,key:string) {
      const alg = 'RS256'
      console.log("verify tok,key",token,key)
      if ((token == clr.token) || (key == clr.key) ) {
        console.log("Invalid Token")
        this.token = clr.token
        this.key = clr.key
        await localStorage.removeItem(PreFixes.LSTOKPREFIX)
        await localStorage.removeItem(PreFixes.LSKEYPREFIX)
        await localStorage.removeItem(PreFixes.LSLOCPREFIX)
        console.log("LS clear")
        return false
      }
      let publicKey:any
      try {
        console.log("verify tok,key",token,key)
        publicKey = await jose.importSPKI(key, alg)
        console.log("pubkey",publicKey)
      } catch (e) {
        console.log("spki failes",e)
        await localStorage.removeItem(PreFixes.LSTOKPREFIX)
        await localStorage.removeItem(PreFixes.LSKEYPREFIX)
        await localStorage.removeItem(PreFixes.LSLOCPREFIX)
        console.log("LS clear")
        return false
      }
      try {
        const { payload, protectedHeader } = await jose.jwtVerify(token, publicKey, {
          issuer: 'https://daten.cafe',
          audience: 'https://daten.cafe',
        })
        console.log(protectedHeader)
        console.log(payload)    //
        // user tier from the login (phase 05): "user" | "dummy" | ...
        this.role = String((payload as { role?: unknown }).role ?? "user")
        console.log("User tier:", this.role)
        return true
      } catch (e) {
        // clear the token
        console.log("Token failed",e)
        this.token = clr.token
        this.key = clr.key
        await localStorage.removeItem(PreFixes.LSTOKPREFIX)
        await localStorage.removeItem(PreFixes.LSKEYPREFIX)
        await localStorage.removeItem(PreFixes.LSLOCPREFIX)
        console.log("LS clear")
        return false
      }
    }
    /*
    const alg = 'RS256'
    const spki = `-----BEGIN PUBLIC KEY-----
    MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAwhYOFK2Ocbbpb/zVypi9
    SeKiNUqKQH0zTKN1+6fpCTu6ZalGI82s7XK3tan4dJt90ptUPKD2zvxqTzFNfx4H
    HHsrYCf2+FMLn1VTJfQazA2BvJqAwcpW1bqRUEty8tS/Yv4hRvWfQPcc2Gc3+/fQ
    OOW57zVy+rNoJc744kb30NjQxdGp03J2S3GLQu7oKtSDDPooQHD38PEMNnITf0pj
    +KgDPjymkMGoJlO3aKppsjfbt/AH6GGdRghYRLOUwQU+h+ofWHR3lbYiKtXPn5dN
    24kiHy61e3VAQ9/YAZlwXC/99GGtw/NpghFAuM4P1JDn0DppJldy3PGFC0GfBCZA
    SwIDAQAB
    -----END PUBLIC KEY-----`
    const publicKey = await jose.importSPKI(spki, alg)
    const jwt =
      'eyJhbGciOiJSUzI1NiJ9.eyJ1cm46ZXhhbXBsZTpjbGFpbSI6dHJ1ZSwiaWF0IjoxNjY5MDU2NDg4LCJpc3MiOiJ1cm46ZXhhbXBsZTppc3N1ZXIiLCJhdWQiOiJ1cm46ZXhhbXBsZTphdWRpZW5jZSJ9.gXrPZ3yM_60dMXGE69dusbpzYASNA-XIOwsb5D5xYnSxyj6_D6OR_uR_1vqhUm4AxZxcrH1_-XJAve9HCw8az_QzHcN-nETt-v6stCsYrn6Bv1YOc-mSJRZ8ll57KVqLbCIbjKwerNX5r2_Qg2TwmJzQdRs-AQDhy-s_DlJd8ql6wR4n-kDZpar-pwIvz4fFIN0Fj57SXpAbLrV6Eo4Byzl0xFD8qEYEpBwjrMMfxCZXTlAVhAq6KCoGlDTwWuExps342-0UErEtyIqDnDGcrfNWiUsoo8j-29IpKd-w9-C388u-ChCxoHz--H8WmMSZzx3zTXsZ5lXLZ9IKfanDKg'
    
    const { payload, protectedHeader } = await jose.jwtVerify(jwt, publicKey, {
      issuer: 'urn:example:issuer',
      audience: 'urn:example:audience',
    })
    
    console.log(protectedHeader)
    console.log(payload)    //
    */
  },
  getters: {
    getAppId: (state) => () => {
      return state.appId;
    },
    getRole: (state) => () => {
      return state.role ?? "user";
    },
    isTokenValid: (state) => async () => {
      const ok = await state.jwtVerify(state.token,state.key)
      console.log("Token valid? ",ok)
      return ok
    },
    getToken: (state) => async () => {
      await state.isTokenValid()
      return state.token;
    },
    getDark: (state) => () => {
      return state.dark;
    },
    getLang: (state) => () => {
      return state.lang;
    },
    getConsent: (state) => () => {
      return state.consent;
    },
    getFullsize: (state) => () => {
      return state.fullsize;
    },
    getExpert: (state) => () => {
      return state.expert;
    },
    getStarter: (state) => () => {
      return state.starter;
    },
    hasStarter: (state) => () => {
      return state.starter != "";
    },
    isStoryLoading: (state) => () => {
      return state.storyLoading
    },
    getFlowrdy: (state) => () => {
      return state.flowrdy
    },
    getFlowids: (state) => () => {
      return state.flowIds
    },
    getStory: (state) => () => {
      return {
        title: state.title,
        author: state.author,
        date: state.date,
        email: state.email,
        link: state.link,
        tags: state.tags,
        category: state.category,
        text: state.text,
        agentTasks: state.agentTasks ?? [],
        agentReplies: state.agentReplies ?? [],
      };
    },
    getAgentTasks: (state) => () => {
      return state.agentTasks ?? [];
    },
    getAgentReplies: (state) => () => {
      return state.agentReplies ?? [];
    },
    exists: (state) => () => {
      return state.token !== "";
    },
  },
});

