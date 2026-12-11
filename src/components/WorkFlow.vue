<script setup lang="ts">
import { ref, computed, onMounted, watch, nextTick } from "vue";

import cytoscape from "cytoscape";


// import extensions
// no context menu!
import edgehandles from "cytoscape-edgehandles";
// register extensions
cytoscape.use(edgehandles);

import type { ElementDefinition } from "cytoscape";
import type { Core, EventObject } from "cytoscape";
import type { NodeSingular, EdgeSingular } from "cytoscape";

import { DataFrame } from "dflib";

// globals
import { Signals, Version, FlowSpec } from "@/services/GlobalDefs";
import eventBus from "@/services/eventBus";
import { StorageTypes } from "@/services/GlobalDefs";

// provider/subscriber
import { PubStore } from "@/services/PubStore";
const providers = PubStore();

// user store
import { UserStore, UserInfo } from "@/services/UserStore";
const userStore = UserStore();

// delay timer
import { DelayTimer } from "@/services/DelayTimer";

// popovers
import ImportPopover from "@/components/popovers/ImportPopover.vue";
import InputselPopover from "@/components/popovers/InputselPopover.vue";
import NodesPopover from "@/components/popovers/NodesPopover.vue";
import CtxPopover from "@/components/popovers/CtxPopover.vue";
import SettingsPopover from "@/components/popovers/SettingsPopover.vue";

// config popups
import CfgValuePop from "@/components/popovers/CfgValuePopover.vue";
import CfgValueParms from "@/components/popovers/CfgValuePopover.vue";
import CfgSelectPop from "@/components/popovers/CfgSelectPopover.vue";
import CfgSelectParms from "@/components/popovers/CfgSelectPopover.vue";
import CfgMixedPop from "@/components/popovers/CfgMixedPopover.vue";
import CfgMixedParms from "@/components/popovers/CfgMixedPopover.vue";

// story pop
import StoryPop from "@/components/popovers/StoryPopover.vue";

// sketch pop
import SketchPop from "@/components/popovers/SketchPop.vue";

// webcam pop
import CamPop from "@/components/popovers/CamPop.vue";

// --------------------
import NodeSel from "@/components/popovers/NodeSel.vue";
import nodeTypes from "@/assets/nodes/nodeTypes.json";
type NodeTypeDef = { thumb: string; [key: string]: unknown };
const nodeTypeDefs = nodeTypes as unknown as Record<string, NodeTypeDef>;
import { nodeFactory } from "@/services/NodeFactory";
import { NodeSpec } from "@/services/GlobalDefs";
import { DcNode } from "@/classes/DcNode"; // base class of nodes

// documentation stuff
// html2canvas while we cannot get the pngs from the plots directly
import html2canvas from "html2canvas";
//
import router from "@/router";
import { PrintStore } from "@/services/PrintStore";
const printStore = PrintStore();

// activation
import { onActivated, onDeactivated, onUpdated } from "vue";

// print test
import html from "@/assets/print/html.json";

onUpdated(() => {
  console.log("Updated");
  // called on initial mount
  // and every time it is re-inserted from the cache
});

onActivated(() => {
  console.log("WF Activated");
  // called on initial mount
  // and every time it is re-inserted from the cache
});

onDeactivated(() => {
  console.log("WF DeActivated");
  // called when removed from the DOM into the cache
  // and also when unmounted
});

// --------------------
// page change on ios modfiy layout. maybe due to animation
// try to restore when entering workspace
import { useRoute } from "vue-router";
const route = useRoute();

onUpdated(() => console.log("updated"));

watch(
  () => route.name,
  async (name) => {
    console.log(`WF: route is now : ${String(name ?? "")}`);
    if (name == "Workspace") {
      await nextTick();
      ww.value = window.innerWidth;
      wh.value = window.innerHeight;
      console.log("ww,wh", ww.value, wh.value);
      // set variable so we can toggle toolbar etc
      smallScreen.value = ww.value <= 996 ? true : false;
      console.log("Small:", smallScreen.value);
      if (!flowWrap.value.style) flowWrap.value.style = {};
      const hf = smallScreen.value ? FlowSpec.SHEIGHT : FlowSpec.LHEIGHT;
      console.log("HF:", hf);
      flowWrap.value.style.height = String(wh.value * hf) + "px";
    }
  }
);
const blockStory = false;
const startStory = async () => {
  const story = await userStore.getStarter();
  console.log("Prepare for story ...", story);
  await userStore.setStarter("");
  await DelayTimer(50);
  if (blockStory) return;
  try {
    await clearFlow();
    await DelayTimer(100);
    const r = await fetch(story);
    const design = await r.json();
    const flow = await initFlow(design);
    if (!flow) {
      console.log("Story load failed");
      alert("ERROR");
      await clearFlow();
    } else {
      console.log("cy,nl", cy.value.json(), nodeList.value.length);
    }
  } catch (e) {
    console.log("Story start failed");
    await clearFlow();
  }
  // reset semaphore
  cyLoading.value = 0;
  await nextTick();
};
// -------------------------------

const props = defineProps<{ msg: string }>();

const emit = defineEmits(["addViz", "delViz", "pdf"]);

const count = ref(0);
const theFlow = ref(null);
const cy = ref();
const cyLoading = ref(0); // protection for story load ?

const ww = ref(800);
const wh = ref(400);
const flowWrap = ref();
const flowLoaded = ref(false);

const ctl = ref();
const fileInput = ref<any>(null);
const scrotDown = ref<any>(null);
const scrotData = ref<string | null>(null);

const popover = ref<PopCtl>({ open: false, dismiss: () => {} });
const inputselPop = ref({});

// next node/edge continuosly increase
const nextNode = ref(1);

const nodeList = ref<any[]>([]);

const nextInsertedX = ref(0);

const smallScreen = ref(false);

const animationStyled = ref(false);

type PopResult = { role: string; data?: any };
type PopCtl = { open: boolean; dismiss: (data: unknown, role?: string) => void };

const sketchOpen = ref(false);
const camOpen = ref(false);
const storyOpen = ref(false);
const settingsOpen = ref(false);
const cfgValueOpen = ref(false);
const cfgSelectOpen = ref(false);
const cfgMixedOpen = ref(false);
// remount keys: the popover components snapshot options in onMounted, so a
// fresh mount per open is needed for currents/labels to match the node config
const cfgValueKey = ref(0);
const cfgSelectKey = ref(0);
const cfgMixedKey = ref(0);
const ctxOpen = ref(false);
const inputselOpen = ref(false);
const nodeOpen = ref(false);
const importOpen = ref(false);

const ctxChoices = ref<string[]>([]);
const inputselPorts = ref<Record<string, unknown>>({});
const cfgValueOptions = ref<any[]>([]);
const cfgSelectOptions = ref<any>({});
const cfgMixedOptions = ref<any[]>([]);
const importDt = ref<any>(null);

let ctxDone: ((x: PopResult) => void) | null = null;
let inputselDone: ((x: PopResult) => void) | null = null;
let cfgValueDone: ((x: PopResult) => void) | null = null;
let cfgSelectDone: ((x: PopResult) => void) | null = null;
let cfgMixedDone: ((x: PopResult) => void) | null = null;
let nodeDone: ((x: PopResult) => void) | null = null;

const ctxResult = ref<PopResult | null>(null);
const inputselResult = ref<PopResult | null>(null);
const cfgValueResult = ref<PopResult | null>(null);
const cfgSelectResult = ref<PopResult | null>(null);
const cfgMixedResult = ref<PopResult | null>(null);
const nodeResult = ref<PopResult | null>(null);

const elements: ElementDefinition[] = [
  // list of graph elements to start with
];

const style: Array<{ selector: string; style: Record<string, string> }> = [
  // the stylesheet for the graph
  {
    selector: "node[name]",
    style: {
      label: "data(name)",
      "text-valign": "bottom",
      "text-halign": "center",
      "background-fit": "contain",
      "background-color": "#fff",
      shape: "rectangle",
      width: "30px",
      height: "30px",
      "border-width": "2px",
    },
  },
  {
    selector: "node[type.shp]",
    style: {
      shape: "data(type.shp)",
    },
  },
  {
    selector: "node[type.bd]",
    style: {
      "border-color": "data(type.bd)",
    },
  },
  {
    selector: "node[type.img]",
    style: {
      "background-image": "data(type.img)",
    },
  },
  // adding a cleass herer seems to not work ... add later
  {
    selector: "edge",
    style: {
      width: "3",
      "line-color": "#ccc",
      "target-arrow-color": "#ccc",
      "target-arrow-shape": "triangle",
      "curve-style": "bezier",
    },
  },
  {
    // special selector if object has data attribute "type"
    selector: "edge[type]",
    style: {
      label: "data(type)",
      "font-size": "10px",
      "text-rotation": "autorotate",
      "text-margin-x": "0px",
      "text-margin-y": "0px",
    },
  },
  {
    //selector: 'edge[type].dark',
    selector: "edge[dark]",
    style: {
      color: "#f88",
      "background-color": "#000",
    },
  },
  // edge extension
  {
    selector: ".eh-preview",
    style: {
      opacity: "1",
      "background-color": "red",
      "line-color": "red",
      "target-arrow-color": "blue",
      "source-arrow-color": "red",
    },
  },
  {
    selector: ".eh-ghost-edge",
    style: {
      opacity: "0",
      "background-color": "green",
      "line-color": "green",
      "target-arrow-color": "blue",
      "source-arrow-color": "red",
    },
  },
  {
    selector: ".eh-source",
    style: {
      "border-width": "2",
      "border-color": "red",
    },
  },
  {
    selector: ".eh-target",
    style: {
      "border-width": "2",
      "border-color": "blue",
    },
  },
];

const layout = {
  name: "preset",
};

// edge handles
const eh = ref();

// context menu

//const ctxMenu = ref()

const ctxOptions = {
  // Customize event to bring up the context menu
  // Possible options https://js.cytoscape.org/#events/user-input-device-events
  evtType: "cxttap",
  // List of initial menu items
  // A menu item must have either onClickFunction or submenu or both
  menuItems: [
    {
      id: "edge1",
      content: "Connect",
      tooltipText: "Start connection",
      selector: "node",
      onClickFunction: async (event: EventObject) => {
        const { target } = event;
        //console.log("Start edge on:",target, target._private.data.id)
        cy.value.edgehandles("enable").disableDrawMode();
        const nd = await cy.value.getElementById(target.data("id"));
        nd.data("edge", "e1"); // set a source type
        //console.log("Node:",nd)
        cy.value.edgehandles().start(nd);
      },
      disabled: false,
    },
    {
      id: "e-remove",
      content: "Remove",
      tooltipText: "Remove selected edges",
      selector: "edge",
      onClickFunction: async (event: EventObject) => {
        const { target } = event;
        console.log("Remove edge:", target);
        const src = target.data().source;
        const dst = target.data().target;
        console.log("S-T:", src, dst);
        cy.value.remove(target);
      },
      disabled: false,
    },
    {
      id: "n-remove",
      content: "Remove",
      tooltipText: "Remove selected nodes",
      selector: "node",
      onClickFunction: async (event: EventObject) => {
        const { target } = event;
        await removeNode(target);
      },
      disabled: false,
    },
  ],
  // css classes that menu items will have
  menuItemClasses: [
    "ctx-item",
    // add class names to this list
  ],
  // css classes that context menu will have
  contextMenuClasses: [
    "ctx-menu",
    // add class names to this list
  ],
  // Indicates that the menu item has a submenu. If not provided default one will be used
  //submenuIndicator: { src: '/submenu-indicator-default.svg', width: 12, height: 12 }
  submenuIndicator: {
    src: "/assets/icon/arrow-right.svg",
    width: "12",
    height: 12,
  },
};

const edgeOptions = {
  edgeParams: function (sourceNode: NodeSingular, targetNode: NodeSingular) {
    console.log("eparms");
    // for edges between the specified source and target
    // return element object to be passed to cy.add() for edge
    return {};
  },
  hoverDelay: 150, // time spent hovering over a target node before it is considered selected
  snap: true, // when enabled, the edge can be drawn by just moving close to a target node (can be confusing on compound graphs)
  loopAllowed: false,
  snapThreshold: 50, // the target node must be less than or equal to this many pixels away from the cursor/finger
  snapFrequency: 15, // the number of times per second (Hz) that snap checks done (lower is less expensive)
  noEdgeEventsInDraw: true, // set events:no to edges during draws, prevents mouseouts on compounds
  disableBrowserGestures: true, // during an edge drawing gesture, disable browser gestures such as two-finger trackpad swipe and pinch-to-zoom
};

const extraItem = {
  id: "n-extra",
  content: "Extra",
  tooltipText: "Extra",
  selector: "node",
  onClickFunction: (event: EventObject) => {
    const { target } = event;
    console.log("Extra on :", target);
  },
  disabled: false,
};

// FIXME maybe the reason we need this is the duplicate mounting ...
watch(flowLoaded, async (a) => {
  console.log("loaded:", a);
  if (a) {
    // setTimeout(flowInit, 100);
    await nextTick(); // not enough
    await DelayTimer(100);
    await flowInit();
    if (userStore.hasStarter()) {
      startStory();
    }
  }
});

//onMounted(async () => {
async function flowInit() {
  console.log("CTR:", theFlow.value);
  cy.value = await cytoscape({
    container: theFlow.value,
    layout: layout,
    style: style,
    elements: elements,
    // initial viewport state:
    zoom: FlowSpec.ZOOM,
    minZoom: FlowSpec.MINZOOM,
    maxZoom: FlowSpec.MAXZOOM,
    pan: { x: 0, y: 0 },
    wheelSensitivity: 0.2,
  });
  if (!cy.value) {
    console.log("cy falied");
  } else {
    await cy.value.center();
    await cy.value.fit();
    // edge handles
    eh.value = await cy.value.edgehandles(edgeOptions);
    // context menu
    //ctxMenu.value = await cy.value.contextMenus(ctxOptions)
    // append. works ... usable via show/hide
    // await ctxMenu.value.appendMenuItem(extraItem)
    //
    const j = await cy.value.json();
    console.log("JSON:", j);

    // add callbacks
    // NB: adding edges will cause temporary edge and node-add/remove event in addition to
    // the final add
    cy.value.on("select", "node", function (event: EventObject) {
      const node = event.target;
      console.log("Node " + node.id() + " was selected");
    });

    cy.value.on("unselect", "node", function (event: EventObject) {
      const node = event.target;
      console.log("Node " + node.id() + " was deselected");
    });


    // When an edge is successfully created, log the event to the console
    cy.value.on(
      "ehcomplete",
      async (
        event: EventObject,
        sourceNode: NodeSingular,
        targetNode: NodeSingular,
        addedEdge: EdgeSingular
      ) => {
        console.log(
          `Edge created from ${sourceNode.id()} to ${targetNode.id()}`
        );
        // check valid elements first
        const t = await cy.value.getElementById(targetNode.data("id"));
        if (t.id() === undefined) {
          console.log("Edge cancelled1");
          return;
        }
        // we have stored the edge type in the source node. copy to edge type
        const e = await cy.value.getElementById(addedEdge.data("id"));
        if (e.id() === undefined) {
          console.log("Edge cancelled2");
          return;
        }
        const s = await cy.value.getElementById(sourceNode.data("id"));
        if (s.id() === undefined) {
          console.log("Edge cancelled3");
          return;
        }
        // check ports, init with first item
        let port: any = { data: Object.keys(t.data("ports"))[0] };
        let block = false;
        const tp = t.data("ports");
        //
        const portsAvail = Object.keys(tp).filter((key) => !tp[key]);
        console.log("Available ports:", portsAvail);
        if ((portsAvail as any) == 0) {
          console.log("No free ports");
          block = true;
        } else {
          // check popover
          if (Object.keys(tp).length > 1) {
            port = await openInputSel(tp);
            console.log("Port:", port);
            if (port.role != "button") {
              // FIXME throws error on removing edge
              // doint later with block seems to be fine
              console.log("Selection cancelled");
              block = true;
              //await addedEdge.remove()
            }
          }
          // add edge name
          console.log(
            "from ",
            s.data("name"),
            " to ",
            t.data("name"),
            ", port: ",
            port.data
          );
          await e.data("type", s.data("edge") + "-" + port.data);
          await s.removeData("edge");
          // we have a new connection from s to t. set up messaging
          const targetIdx = nodeList.value.findIndex(
            (item) => item.id == t.id()
          );
          if (targetIdx == -1) throw new Error("Invalid instance");
          const targetInstance = nodeList.value[targetIdx];
          const signal = Signals.UPDPREFIX + s.id();
          await targetInstance.msgOn(Signals.UPDPREFIX + s.id(), port.data);
          // check if data avail for source if root
          if (providers.exists(s.id()) && providers.isLoadedRoot(s.id())) {
            //console.log("Send signal ", Signals.UPDPREFIX + s.id())
            await eventBus.emit(Signals.UPDPREFIX + s.id());
          }
          //
        }

        // test blocking
        if (!block) {
          // update node data
          t.data("ports")[port.data] = true;
          // update edge data
          await e.data("port", port.data);
        } else {
          console.log("Removing edge", e.id());
          if (e.id() !== undefined) {
            try {
              console.log("NOW");
              await e.remove();
              //await addedEdge.remove()
              console.log("removed ...");
            } catch (err) {
              console.log("remove failed:", (err as Error).message);
            }
          }
        }
      }
    );

    // disable edges from endpoints (chart, table, output)

    // dbltab copy of dblclick
    // try taphold instead of dbltap. latter not working on ios?
    // taphold alos not working
    cy.value.on("taphold", "node", async function (event: EventObject) {
      const pos = event.position || (event as EventObject & { cyPosition?: { x: number; y: number } }).cyPosition;
      console.log(
        "Node dbltap or dblclick at ",
        pos,
        event.target.data("id"),
        event
      );
      const id = event.target.data("id");
      const idx = nodeList.value.findIndex((e) => e.id == id);
      if (idx == -1) throw new Error("Invalid id");
      const instance = nodeList.value[idx];
      const options = ["config", "remove"];
      switch (instance.type) {
        case NodeSpec.CHART:
        case NodeSpec.TABLE:
        case NodeSpec.MAP:
        case NodeSpec.OUTPUT:
          options.push("download");
          break;
        case NodeSpec.INPUT:
          options.push("upload");
          options.push("connect");
          break;
        default:
          options.push("connect");
      }
      const nodeAction = await openCtxPopover(options.sort());
      if (nodeAction.role != "button") return;
      const nd = await cy.value.getElementById(id);
      const { target } = event;
      // or event.target
      console.log("Action:", nodeAction);
      switch (nodeAction.data) {
        case "config":
          console.log("Config");
          await configNode(instance);
          break;
        case "upload":
          console.log("Upload");
          // set target
          dataFileTarget.value = instance;
          dataFileInput.value.click();
          break;
        case "download":
          console.log("Download");
          // we need the instance here to find sources
          downloadData(instance);
          break;
        case "connect":
          console.log("Connect");
          await nd.data("edge", "e1"); // set a source type
          //console.log("Node:",nd)
          await cy.value.edgehandles().start(nd);
          break;
        case "remove":
          console.log("Remove");
          await removeNode(target);
          break;
        default:
          throw new Error("Invalid CTX action: " + nodeAction.data);
      }
    });

    cy.value.on("taphold", "edge", async function (event: EventObject) {
      console.log("Edge taphold ", event.target.data("id"), event);
      const id = event.target.data("id");
      const options = ["remove"];
      const action = await openCtxPopover(options.sort());
      if (action.role != "button") return;
      console.log("Action:", action);
      const { target } = event;
      const src = target.data().source;
      const dst = target.data().target;
      switch (action.data) {
        case "remove":
          console.log("Remove edge");

          console.log("Remove edge:", target);
          console.log("S-T:", src, dst);
          cy.value.remove(target);

          break;
        default:
          throw new Error("Invalid CTX action: " + action.data);
      }
    });

    cy.value.on("dblclick", "edge", async function (event: EventObject) {
      const pos = event.position || (event as EventObject & { cyPosition?: { x: number; y: number } }).cyPosition;
      console.log("Edge dblclick at ", pos, event);
    });
    // remove handlers. remove edge will be triggered on delete node with edges
    cy.value.on("remove", "node", function (event: EventObject) {
      console.log("Remove node event:", event.target.data());
    });
    cy.value.on("remove", "edge", async function (event: EventObject) {
      console.log("Remove edge event:", event.target.data());
      // get port + target parameters from edge:
      const dt = event.target.data();
      console.log("DT:", dt);
      const port = dt.port;
      const dst = dt.target;
      const src = dt.source;
      console.log("Port,target:", port, dst);
      if (dst == undefined || port === undefined) return;
      // get target node
      const destNode = cy.value.getElementById(dst);
      if (destNode == undefined || destNode.data() === undefined) return;
      console.log(
        "tnode:",
        destNode,
        destNode.data(),
        destNode.data().ports[port]
      );
      // remove port assignment
      destNode.data().ports[port] = false;
      console.log("tnode port new:", destNode.data().ports[port]);
      // also remove messaging
      console.log("Removing listener at:", dst);
      const dstIdx = nodeList.value.findIndex((item) => item.id == dst);
      if (dstIdx == -1) {
        throw new Error("Dst invalid");
      }
      const signal = Signals.UPDPREFIX + src;
      console.log("Singal off:", signal);
      await nodeList.value[dstIdx].msgOff(signal);
    });
  }
  // finally set init
  userStore.setFlowrdy(true);
}

const fakePrint = false;
const htmlDocs = async () => {
  console.log("Make PDF via HTML");
  //alert("Preparing PDF. Current flow will be lost (sorry). Click OK then wait a moment ...");
  // fake
  console.log("Preparing PDF ...");
  await nextTick();
  let htm;
  if (fakePrint) htm = html.part;
  else {
    // -----------------------------
    const story = userStore.getStory();
    const imgWidth = 160;

    // h1 braks article. don't put inside!
    htm = "<style '" + html.style.page + "'></style>\n";
    htm += "<div style='" + html.style.div + "'>\n";
    htm += "<h1 style='" + html.style.h1 + "'>Daten.Cafe</h1>\n";
    htm +=
      "<img  style='" +
      html.style.logoimg +
      "' src='/img/logo/datencafe.png'/>\n\n";

    htm += "<article style='" + html.style.article + "'> \n";
    htm += "<h2 style='" + html.style.h2 + "'>Story</h2>\n";
    htm += "<h3 style='" + html.style.h3 + "'>" + story.title + "</h3>\n";
    htm += "<ul style='" + html.style.ul + "'>\n";
    htm +=
      "<li style='" + html.style.li + "'>Author: " + story.author + "</li>\n";
    htm += "<li style='" + html.style.li + "'>Date: " + story.date + "</li>\n";
    htm +=
      "<li style='" +
      html.style.li +
      "'>Category: " +
      story.category +
      "</li>\n";
    htm += "</ul>\n";
    htm += "</p style='" + html.style.p + "'>" + story.text + "</>\n";

    // add meta rsources
    htm += "<h2 style='" + html.style.h2 + "'>Resouce Information</h2>\n";
    htm += "<ul style='" + html.style.ul + "'>\n";
    for (const node of nodeList.value) {
      // we read all nodes as meta might be introduces at later stages as well
      // not only at input nodes
      if (providers.exists(node.id)) {
        const meta = providers.getMeta(node.id);
        for (const item of ["url", "date", "license", "attribution"]) {
          if (meta[item] !== undefined) {
            htm +=
              "<li style='" +
              html.style.li +
              "'>" +
              item +
              ": " +
              meta[item] +
              "</li>\n";
          }
        }
      }
    }
    htm += "</ul>\n";
    htm += "</article>\n\n";

    htm += "<article style='" + html.style.article + "'>\n";

    htm += "<h2 style='" + html.style.h2 + "'>Workflow</h2>\n";
    // get flow image
    // extent:  { x1, y1, x2, y2, w, h }.
    await cy.value.fit();
    //console.log("Flow aspect:",flowWidth, flowHeight, flowAspect)
    const wf = await cy.value.png({
      output: "base64uri",
      bg: "#ffffff",
      full: false,
      scale: 1,
      maxWidth: 1280,
    });

    htm +=
      "<img  style='" +
      html.style.docimg +
      "'class='docimg' src='" +
      wf +
      "'>\n\n";

    htm += "</article>\n\n";

    htm += "<h2 style='" + html.style.h2 + "'>Display</h2>\n";

    // get display nodes
    const displayNodes = nodeList.value.filter((i) => i.display);
    for (const instance of displayNodes) {
      htm += "<article style='" + html.style.article + "'>\n";
      const divName = instance.id.toUpperCase();
      htm += "<h3 style='" + html.style.h3 + "'>" + divName + "</h3>\n";
      //console.log("Instance:",instance,instance.getImage)
      const png = await instance.getImage();
      htm += "<img  style='" + html.style.docimg + "' src='" + png + "'>\n\n";

      htm += "</article>\n";
      htm += "</div>\n";
    }
    // -----------------------------
  }

  //console.log(htm)

  // push to print page
  await printStore.set(htm);
  await nextTick();
  await router.push({
    name: "PrintPage",
  });
};

// FIXME ---------------------------------
// test: sketch popover popover
const handleSketchDismiss = (payload?: unknown, role?: string) => {
  if (!sketchOpen.value) {
    return;
  }
  console.log("Dismiss: ", { role: role ?? "button", data: payload });
  sketchOpen.value = false;
  popover.value.open = false;
};

const sketchClosed = () => {
  if (popover.value.open) {
    console.log("Dismiss: ", { role: "backdrop", data: undefined });
    popover.value.open = false;
  }
};

const openSketchPop = async () => {
  console.log("Open Pop");
  sketchOpen.value = true;
  popover.value = { open: true, dismiss: handleSketchDismiss };
};
// -------------------------------------------------
// FIXME ---------------------------------
// test: webcam popover popover
const handleCamDismiss = (payload?: unknown, role?: string) => {
  if (!camOpen.value) {
    return;
  }
  console.log("Dismiss: ", { role: role ?? "button", data: payload });
  camOpen.value = false;
  popover.value.open = false;
};

const camClosed = () => {
  if (popover.value.open) {
    console.log("Dismiss: ", { role: "backdrop", data: undefined });
    popover.value.open = false;
  }
};

const openCamPop = async () => {
  console.log("Open Pop");
  camOpen.value = true;
  popover.value = { open: true, dismiss: handleCamDismiss };
};
// -------------------------------------------------

// story popover
const handleStoryDismiss = (payload?: unknown, role?: string) => {
  if (!storyOpen.value) {
    return;
  }
  console.log("Dismiss: ", { role: role ?? "button", data: payload });
  storyOpen.value = false;
  popover.value.open = false;
};

const storyClosed = () => {
  if (popover.value.open) {
    console.log("Dismiss: ", { role: "backdrop", data: undefined });
    popover.value.open = false;
  }
};

const openStoryPop = async () => {
  console.log("Open Pop");
  console.log("cy,nl:", cy.value.json(), nodeList.value.length);
  storyOpen.value = true;
  popover.value = { open: true, dismiss: handleStoryDismiss };
};

// setings popover
const handleSettingsDismiss = (payload?: unknown, role?: string) => {
  if (!settingsOpen.value) {
    return;
  }
  console.log("Dismiss: ", { role: role ?? "button", data: payload });
  settingsOpen.value = false;
  popover.value.open = false;
};

const settingsClosed = () => {
  if (popover.value.open) {
    console.log("Dismiss: ", { role: "backdrop", data: undefined });
    popover.value.open = false;
  }
};

const openSettingsPop = async () => {
  console.log("Open Pop");
  settingsOpen.value = true;
  popover.value = { open: true, dismiss: handleSettingsDismiss };
};

onMounted(async () => {
  //
  ww.value = window.innerWidth;
  wh.value = window.innerHeight;
  console.log("ww,wh", ww.value, wh.value);
  // set variable so we can toggle toolbar etc
  smallScreen.value = ww.value <= 996 ? true : false;
  if (!flowWrap.value.style) flowWrap.value.style = {};
  const hf = smallScreen.value ? FlowSpec.SHEIGHT : FlowSpec.LHEIGHT;
  console.log("HF:", hf);
  flowWrap.value.style.height = String(wh.value * hf) + "px";

  flowLoaded.value = true;

  // subscribe on triggerstory
  eventBus.on(Signals.TRIGGERSTORY, async () => {
    const ids = await userStore.getFlowids();
    console.log("Stored ids:", ids);
    if (userStore.hasStarter()) {
      startStory();
    }
  });

  // subscribe on iframe loading signal
  eventBus.on(Signals.URLOADPREFIX, async (data: string) => {
    console.log("on iframe:", data);
    await openIframe(data);
    setTimeout(closeIframe, 1000);
  });

  // subscribe to resize
  eventBus.on(Signals.RESIZE, async () => {
    console.log("resize");
    await DelayTimer(200);
    await cy.value.resize();
  });

  // subscribe to nodeanimate
  eventBus.on(Signals.NODEANIMATE, async (id: string) => {
    console.log("animate", id);
    try {
      const node = await cy.value.getElementById(id);
      const data = await node.data();
      const oldShp = data.type.shp;
      node.style("shape", "star");

      await DelayTimer(100);
      setTimeout(() => { void resetShp(id, oldShp); }, 1000);
      console.log("Animated");
    } catch (e) {
      console.log("Node not there ...", id);
    }
  });
  const resetShp = (id: string, shp: string) => {
    const node = cy.value.getElementById(id);
    node.style("shape", shp);
  };

  //flowWrap.value.addEventListener("sel",()=>{console.log("sel")})
  //addEventListener("sel",flowWrap.value,(e)=>{console.log("sel",e)})
  eventBus.on("popUp", (data) => defaultPopupHandler(data));

});


const cfgValueFinish = (data: unknown, role?: string) => {
  cfgValueResult.value = { role: role ?? "button", data: data as any };
  cfgValueOpen.value = false;
  popover.value.open = false;
};

const cfgValueClosed = () => {
  if (cfgValueDone) {
    const done = cfgValueDone;
    cfgValueDone = null;
    done(cfgValueResult.value ?? { role: "backdrop", data: undefined });
    cfgValueResult.value = null;
  }
  popover.value.open = false;
};

const openCfgValuePopover = async (options: any) => {
  // set popup handler
  eventBus.off("popUp");
  eventBus.on("popUp", (data: unknown) => {
    console.log("Pop default signal:", data);
    const msg = data as { id: string; value?: string };
    switch (msg.id) {
      case "close":
        popover.value.dismiss(data, "button");
        break;
      case "cancel":
        popover.value.dismiss(data, "backdrop");
        break;
      default:
        console.log("Handle data here:", data);
    }
  });
  cfgValueResult.value = null;
  cfgValueKey.value++; // fresh popover state per open
  cfgValueOptions.value = options;
  cfgValueOpen.value = true;
  popover.value = { open: true, dismiss: cfgValueFinish };
  const x = await new Promise<PopResult>((resolve) => {
    cfgValueDone = resolve;
  });
  cfgValueOpen.value = false;
  eventBus.off("popUp");
  // restore default handler
  eventBus.on("popUp", (data: unknown) => defaultPopupHandler(data));
  return x;
};

const cfgSelectFinish = (data: unknown, role?: string) => {
  cfgSelectResult.value = { role: role ?? "button", data: data as any };
  cfgSelectOpen.value = false;
  popover.value.open = false;
};

const cfgSelectClosed = () => {
  if (cfgSelectDone) {
    const done = cfgSelectDone;
    cfgSelectDone = null;
    done(cfgSelectResult.value ?? { role: "backdrop", data: undefined });
    cfgSelectResult.value = null;
  }
  popover.value.open = false;
};

const openCfgSelectPopover = async (options: any) => {
  // set popup handler
  eventBus.off("popUp");
  eventBus.on("popUp", (data: unknown) => {
    console.log("Pop default signal:", data);
    const msg = data as { id: string; value?: string };
    switch (msg.id) {
      case "close":
        popover.value.dismiss(data, "button");
        break;
      case "cancel":
        popover.value.dismiss(data, "backdrop");
        break;
      default:
        console.log("Handle data here:", data);
    }
  });
  cfgSelectResult.value = null;
  cfgSelectKey.value++; // fresh popover state per open
  cfgSelectOptions.value = options;
  cfgSelectOpen.value = true;
  popover.value = { open: true, dismiss: cfgSelectFinish };
  const x = await new Promise<PopResult>((resolve) => {
    cfgSelectDone = resolve;
  });
  cfgSelectOpen.value = false;
  eventBus.off("popUp");
  // restore default handler
  eventBus.on("popUp", (data: unknown) => defaultPopupHandler(data));
  return x;
};

const cfgMixedFinish = (data: unknown, role?: string) => {
  cfgMixedResult.value = { role: role ?? "button", data: data as any };
  cfgMixedOpen.value = false;
  popover.value.open = false;
};

const cfgMixedClosed = () => {
  if (cfgMixedDone) {
    const done = cfgMixedDone;
    cfgMixedDone = null;
    done(cfgMixedResult.value ?? { role: "backdrop", data: undefined });
    cfgMixedResult.value = null;
  }
  popover.value.open = false;
};

const openCfgMixedPopover = async (options: any) => {
  // set popup handler
  eventBus.off("popUp");
  eventBus.on("popUp", (data: unknown) => {
    console.log("Pop default signal:", data);
    const msg = data as { id: string; value?: string };
    switch (msg.id) {
      case "close":
        popover.value.dismiss(data, "button");
        break;
      case "cancel":
        popover.value.dismiss(data, "backdrop");
        break;
      default:
        console.log("Handle data here:", data);
    }
  });
  cfgMixedResult.value = null;
  cfgMixedKey.value++; // fresh popover state per open
  cfgMixedOptions.value = options;
  cfgMixedOpen.value = true;
  popover.value = { open: true, dismiss: cfgMixedFinish };
  const x = await new Promise<PopResult>((resolve) => {
    cfgMixedDone = resolve;
  });
  cfgMixedOpen.value = false;
  eventBus.off("popUp");
  // restore default handler
  eventBus.on("popUp", (data: unknown) => defaultPopupHandler(data));
  return x;
};

const ctxFinish = (data: unknown, role?: string) => {
  ctxResult.value = { role: role ?? "button", data: data as any };
  ctxOpen.value = false;
  popover.value.open = false;
};

const ctxClosed = () => {
  if (ctxDone) {
    const done = ctxDone;
    ctxDone = null;
    done(ctxResult.value ?? { role: "backdrop", data: undefined });
    ctxResult.value = null;
  }
  popover.value.open = false;
};

const openCtxPopover = async (options: any) => {
  ctxResult.value = null;
  ctxChoices.value = options;
  ctxOpen.value = true;
  popover.value = { open: true, dismiss: ctxFinish };
  const x = await new Promise<PopResult>((resolve) => {
    ctxDone = resolve;
  });
  ctxOpen.value = false;
  return x;
};

//const openInputSel = async (ev: Event) => {
const inputselFinish = (data: unknown, role?: string) => {
  inputselResult.value = { role: role ?? "button", data: data as any };
  inputselOpen.value = false;
  popover.value.open = false;
};

const inputselClosed = () => {
  if (inputselDone) {
    const done = inputselDone;
    inputselDone = null;
    done(inputselResult.value ?? { role: "backdrop", data: undefined });
    inputselResult.value = null;
  }
  popover.value.open = false;
};

const openInputSel = async (ports: Record<string, unknown>) => {
  inputselResult.value = null;
  inputselPorts.value = ports;
  inputselOpen.value = true;
  popover.value = { open: true, dismiss: inputselFinish };
  const x = await new Promise<PopResult>((resolve) => {
    inputselDone = resolve;
  });
  inputselOpen.value = false;
  return x;
};

const nodeFinish = (data: unknown, role?: string) => {
  nodeResult.value = { role: role ?? "button", data: data as any };
  nodeOpen.value = false;
  popover.value.open = false;
};

const nodeClosed = () => {
  if (nodeDone) {
    const done = nodeDone;
    nodeDone = null;
    done(nodeResult.value ?? { role: "backdrop", data: undefined });
    nodeResult.value = null;
  }
  popover.value.open = false;
};

const handleNodeDismiss = (payload?: unknown) => {
  nodeFinish(payload, "button");
};

const handleImportDismiss = (payload?: unknown, role?: string) => {
  if (!importOpen.value) {
    return;
  }
  importOpen.value = false;
  popover.value.open = false;
};

const importClosed = () => {
  if (popover.value.open) {
    popover.value.open = false;
  }
};

const openNodeSel = async () => {
  nodeResult.value = null;
  nodeOpen.value = true;
  popover.value = { open: true, dismiss: nodeFinish };
  const x = await new Promise<PopResult>((resolve) => {
    nodeDone = resolve;
  });
  nodeOpen.value = false;
  console.log(x);
  console.log("Dismiss: ", x);
  if (x.role == "button") {
    const nt = x.data as string;
    console.log("Type from popup:", nt);
    // find node
    return nt;
  } else {
    return "";
  }
};

const openPopover = async (ev: Event) => {
  // create dummy dataframe for test
  const df = new DataFrame({
    x1: [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5],
    y1: [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5],
    z1: [
      "asa",
      "dw",
      "ddddW",
      "y",
      "",
      "asa",
      "dw",
      "ddddW",
      "y",
      "",
      "asa",
      "dw",
      "ddddW",
      "y",
      "",
    ],
    x2: [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5],
    y2: [1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 1, 2, 3, 4, 5],
    z2: [
      "asa",
      "dw",
      "ddddW",
      "y",
      "",
      "asa",
      "dw",
      "ddddW",
      "y",
      "",
      "asa",
      "dw",
      "ddddW",
      "y",
      "",
    ],
  });
  // test json to/ftom
  const dfj = df.toJSON(true);
  console.log("JSON:", dfj);
  const df2 = new DataFrame(dfj);
  df2.print();

  importDt.value = df;
  importOpen.value = true;
  popover.value = { open: true, dismiss: handleImportDismiss };
};

const createEvent = async () => {
  console.log("Create event");
  await openNodeSel();
};


// pan dims are 2000x1000. also size at zoom=1
// larger zoom size becomes smaller

function panLeft() {
  if (cy.value.pan().x > 100) {
    cy.value.panBy({ x: -100, y: 0 });
  }
  console.log("Extent:", cy.value.extent());
  return cy.value.pan();
}
function panRight() {
  if (cy.value.pan().x < 2000) {
    cy.value.panBy({ x: 100, y: 0 });
  }
  console.log("Extent:", cy.value.extent());
  return cy.value.pan();
}
function panDown() {
  if (cy.value.pan().y < 1000) {
    cy.value.panBy({ x: 0, y: 100 });
  }
  console.log("Extent:", cy.value.extent());
  return cy.value.pan();
}
function panUp() {
  if (cy.value.pan().y > 100) {
    cy.value.panBy({ x: 0, y: -100 });
  }
  console.log("Extent:", cy.value.extent());
  return cy.value.pan();
}

function zoomIn() {
  // get panning position first
  const p = cy.value.pan();
  const z = cy.value.zoom();
  if (z < FlowSpec.MAXZOOM) cy.value.zoom(Math.floor(z + 1));
  else cy.value.zoom(FlowSpec.MAXZOOM);
  console.log("Extent:", cy.value.extent());
  return cy.value.zoom();
}
function zoomOut() {
  const z = cy.value.zoom();
  if (z > FlowSpec.MINZOOM)
    cy.value.zoom(Math.max(Math.floor(z - 1), FlowSpec.MINZOOM));
  else cy.value.zoom(FlowSpec.MINZOOM);
  console.log("Extent:", cy.value.extent());
  return cy.value.zoom();
}
function zoomFit() {
  cy.value.fit();
  console.log("Extent:", cy.value.extent());
  return cy.value.zoom();
}
function extent() {
  const x = cy.value.extent();
  console.log("Extent:", x);
  return x;
}

async function removeNode(target: NodeSingular) {
  console.log("Remove node:", target);
  cy.value.remove(target);
  const instance = target.data("instance");
  if (instance.display) {
    emit("delViz", instance.id);
  }
  // remove from nodelist
  const idx = nodeList.value.findIndex((item) => item.id == instance.id);
  if (idx == -1) {
    throw new Error("Invalid instance");
  }
  if (nodeList.value[idx].type == NodeSpec.GEN) {
    // stop generators
    console.log("Stopping generator on ", nodeList.value[idx].id);
    await nodeList.value[idx].stop();
  }
  nodeList.value.splice(idx, 1);
}

async function configNode(instance: any) {
  console.log("Node config:", instance.id);
  console.log("Config:", instance.config);
  if (instance.config.pop === undefined) {
    console.log("No config");
    return;
  }
  let config: any = {};
  switch (instance.config.pop) {
    case "value":
      config = await openCfgValuePopover(instance.config.options);
      if (config.role == "button") {
        config = JSON.parse(config.data.value);
        console.log("Updating instance with ", config);
        instance.configure(config); // value array
      }
      break;
    case "select":
      config = await openCfgSelectPopover(instance.config.options);
      if (config.role == "button") {
        config = config.data.value;
        console.log("Updating instance with ", config);
        instance.configure(config); // value array
      }
      break;
    case "mixed":
      console.log(instance.config.options);
      config = await openCfgMixedPopover(instance.config.options);
      if (config.role == "button") {
        config = config.data.value;
        console.log("Updating instance with ", config);
        instance.configure(config); // value array
      }
      break;
    default:
      throw new Error("Invalid config pop");
  }
  //const url = "https://raw.githubusercontent.com/digital-codes/datencafe/main/public/data/d3-date-sample.csv"
  //const url = "https://transparenz.karlsruhe.de/dataset/cc50eb96-6c3d-4d6f-9dcd-c56c4969ff59/resource/565c1c6e-a50c-46d2-8638-22896d21096f/download/altersstruktur-der-bevolkerung-unter-3-jahrige-nach-geschlecht.csv"
  //await instance.load(url)
}

async function newNode() {
  console.log("Add node");
  const nodeType = await openNodeSel();
  console.log("NodeType from add node", nodeType);
  if (nodeType != "") {
    console.log("Type selected:", nodeType);
    console.log("Type:", nodeTypeDefs[nodeType]);
    // properties
    const nodeIcon = nodeTypeDefs[nodeType].thumb;
    const newId = "N" + String(nextNode.value++);
    const data = {
      //group: 'nodes',
      id: newId,
    };
    // add node
    // first get pan dimentsions
    const pan = cy.value.pan();
    const xtent = cy.value.extent();
    console.log("Pan:", pan, xtent);
    // set x position to middle // left[], y to center
    const xpos = xtent.x1 + xtent.w / 2 + nextInsertedX.value++ * 5;
    const ypos = xtent.y1 + xtent.h / 2 + nextInsertedX.value++ * 5;
    const newNode = await cy.value.add({
      data: data,
      position: {
        x: xpos,
        y: ypos,
      },
    });
    // create class instance
    try {
      const instance: any = await nodeFactory(newId, nodeTypeDefs[nodeType]);
      // check consent here
      // get ports and edges from instance
      const ports: Record<string, boolean> = {};
      instance.ports.forEach((p: string) => {
        ports[p] = false;
      });
      console.log("Ports:", ports);
      // we don't use edges yet ...
      const edges: Record<string, boolean> = {};
      instance.edges.forEach((e: string) => {
        edges[e] = false;
      });
      console.log("Edges:", edges);
      // determine style (shape,color) from type
      // good shapes: ellipse, rectange, roundrectangle, diamond
      let shape, border;
      switch (instance.type) {
        case NodeSpec.CHART:
        case NodeSpec.TABLE:
          shape = "rectangle";
          border = "#0f0";
          break;
        case NodeSpec.PROC:
          shape = "roundrectangle";
          border = "#000";
          break;
        case NodeSpec.INPUT:
        case NodeSpec.GEN:
          shape = "round-octagon";
          border = "#00f";
          break;
        default:
          shape = "ellipse";
          border = "#f00";
      }
      // set data
      const nodeData = {
        name: newId,
        ports: ports,
        instance: {
          id: instance.id,
          name: instance.name,
          type: instance.type,
          display: instance.display | Number(false),
        },
        type: {
          name: nodeType,
          shp: shape,
          bd: border,
          img: "url('" + nodeIcon + "')",
        },
      };
      newNode.data(nodeData);
      console.log("New node:", newNode.data());
      //console.log("After add node:",JSON.stringify(cy.value.json()))
      // check if we need to create a new diagram element
      if (instance.display) {
        emit("addViz", nodeData.instance);
      } else {
        console.log("No display on ", nodeData.instance);
      }
      // add to list
      nodeList.value.push(instance);
    } catch (err) {
      alert("Invalid instance:" + (err as Error).message);
      clearFlow();
      return;
    }
  } else {
    console.log("Cancelled. Removing:");
  }
}

function defaultPopupHandler(data: unknown) {
  console.log("on PopUp:", data);
  // test if we can do something else while popover is active ..
  // allow to close on specific return value. only if open
  if (popover.value.open) {
    popover.value.dismiss(data, "button");
  }
}

function loadFlow() {
  console.log("Load flow");
  fileInput.value.click();
}

async function handleFlowUpload(event: Event) {
  const files = (event.target as HTMLInputElement).files!;
  console.log("Files loaded:", files.length);
  console.log(files[0]);
  // Do something with the uploaded files
  const reader = new FileReader();
  reader.onload = async () => {
    const text = reader.result;
    //const df = new DataFrame(text, { delimiter: delimiter.value });
    //dataframe.value = df;
    const design = JSON.parse(text as string);
    console.log("design loaded:", design);
    const flow = await initFlow(design);
    if (flow == false) {
      clearFlow();
    }
  };
  await reader.readAsText(files[0]);
}

async function initFlow(design: any) {
  // FIXME version missing
  const fields = Object.keys(design);
  console.log("Fields:", fields);
  if (!fields.includes("version")) throw new Error("Version missing");
  if (design.version != Version) {
    alert(
      "Version mismatch: loaded " + design.version + " - current " + Version
    );
    throw new Error("Version mismatch");
  }
  if (!fields.includes("flow")) throw new Error("Flow missing");
  if (!fields.includes("nodes")) throw new Error("Nodes missing");
  if (!fields.includes("data")) throw new Error("Data missing");
  if (!fields.includes("next")) throw new Error("Next missing");
  if (!fields.includes("story")) throw new Error("Story missing");
  // set next id
  nextNode.value = design.next;
  // set story
  await userStore.setTitle(design.story.title);
  await userStore.setAuthor(design.story.author);
  await userStore.setDate(design.story.date);
  await userStore.setEmail(design.story.email);
  await userStore.setLink(design.story.link);
  await userStore.setCategory(design.story.category);
  await userStore.setTags(design.story.tags);
  await userStore.setText(design.story.text);
  // set flow
  try {
    const oldFlow = await cy.value.json();
    //console.log("Old:", JSON.stringify(oldFlow));
    await cy.value.json(design.flow);
    console.log("Setting flow OK");
    const newFlow = await cy.value.json();
    // console.log("New:", JSON.stringify(newFlow));
    await cy.value.fit();
    await cy.value.minZoom(FlowSpec.MINZOOM);
    await cy.value.maxZoom(FlowSpec.MAXZOOM);
  } catch (e) {
    console.log("Setting flow failed:", (e as Error).message);
    return false;
  }
  try {
    await providers.init(design.data);
    console.log("Setting data OK");
  } catch (e) {
    console.log("Setting data failed:", (e as Error).message);
    return false;
  }
  const consentOk = await userStore.getConsent();
  try {
    for (const n of design.nodes) {
      // design.nodes.forEach(async (n) => {
      console.log("Node:", n.id, n.classname);
      // create the class instance
      try {
        const instance: any = await nodeFactory(n.id, nodeTypeDefs[n.classname]);
        console.log("instance:", instance);
        if (instance.consent && !consentOk) {
          alert("Flow needs GDPR/DSGVO consent. Go to settings!");
          return false;
        }
        if (instance.display) {
          await emit("addViz", {
            id: instance.id,
            name: instance.name,
            type: instance.type,
          });
        }
        // configure
        //console.log("Config:", n.config);
        instance.config = n.config;
        // a configuration loaded from the store activates the node at once
        // (visualization nodes otherwise wait for an explicit configure)
        if (n.config?.options?.length > 0) {
          instance.configured = true;
        }
        // FIXME check running state on generator
        if (instance.type == NodeSpec.GEN) {
          const runIdx = instance.config.options.findIndex((item: any) => {
            return item.id == "run";
          });
          if (runIdx == -1) throw new Error("Invalid config at run");
          if (parseInt(instance.config.options[runIdx].value) != 0) {
            //console.log("Starting generator on ", instance.id);
            instance.run();
          }
        }
        // signalling
        //console.log("Signals:", n.sigs);
        for (const s of n.sigs) {
          //n.sigs.forEach(async (s) => {
          //console.log("Signal on for ", s);
          await instance.msgOn(s.signal, s.port);
        }
        // add to list
        nodeList.value.push(instance);
      } catch (e) {
        console.log(
          "Instance constructor failed:",
          (e as Error).message,
          n.id,
          n.classname
        );
        return false;
      }
    }
    console.log("Nodes created: ", nodeList.value.length);
  } catch (e) {
    console.log("Setting nodes failed:", (e as Error).message);
    return false;
  }
  // finally trigger updates on root nodes
  // FIXME we should wait until all nodes are processed ... might need a watch item
  await DelayTimer(1000);
  const roots = await providers.getLoadedRoots();
  //console.log("Roots:",roots)
  for (const n of roots) {
    //console.log("Root id:",n.id)
    const signal = Signals.UPDPREFIX + n.id;
    await eventBus.emit(signal);
    await DelayTimer(50);
  }
  return true;
}


async function clearFlow() {
  console.log("Clear flow");
  await cy.value.remove("*");
  //await cy.value.remove("edges")
  //await cy.value.remove("nodes")
  await cy.value.removeData();
  // clear storage
  providers.clear();
  // remove node messaging
  console.log("also remove charts");
  for (const n of nodeList.value) {
    // remove listeners
    n.signals.forEach((s: { signal: string }) => n.msgOff(s.signal));
    // remove charts
    if (n.display) {
      emit("delViz", n.id);
    }
    if (n.type == NodeSpec.GEN) {
      const runIdx = n.config.options.findIndex((item: any) => {
        return item.id == "run";
      });
      if (runIdx == -1) throw new Error("Invalid config at run");
      if (parseInt(n.config.options[runIdx].value) != 0) {
        console.log("Stopping generator on ", n.id);
        n.stop();
      }
    }
  }
  // remove all nodes
  nodeList.value = [];
  // clear story
  await userStore.clearStory();
  console.log(userStore.getStory());
}

async function screenShot() {
  console.log("Screenshot");
  scrotData.value = await cy.value.png({
    output: "base64uri",
    bg: "#ffffff",
    maxWidth: 1920,
  });
  await DelayTimer(100);
  await scrotDown.value.click();
}

// this way the computation is repeated always.
// compute only after button click
const downUrl = ref();
const downName = ref("")


const urlComplete = ref(false);
const flowLink = ref();
const flowLinkSm = ref();
const flowLinkLg = ref();
const generateFlowUrl = async () => {
  if (nodeList.value.length == 0) {
    console.log("Flow empty");
    return "/#";
  }
  urlComplete.value = false;
  await DelayTimer(50);
  console.log("Save flow");

  const flow = await cy.value.json();
  //console.log("Flow",flow)
  const nodes = [];
  for (const n of nodeList.value) {
    nodes.push(await n.json());
  }
  //console.log("Nodes",nodes)
  const fullSize = await userStore.getFullsize();
  const data = await providers.json();
  if (!fullSize) {
    // delete all data
    for (const i in data) {
      data[i].data = {};
      data[i].loaded = false;
    }
  }
  // https://stackoverflow.com/questions/72997146/how-to-push-data-to-local-json-file-on-button-click-using-javascript
  try {
    const contentType = "application/json";
    const story = await userStore.getStory();
    console.log("Story:", story);
    const flowData = await JSON.stringify(
      {
        version: Version,
        flow: flow,
        nodes: nodes,
        data: data,
        next: nextNode.value,
        story: story,
      },
      null,
      2
    );
    const blob = await new Blob([flowData], { type: contentType });
    const newUrl = await window.URL.createObjectURL(blob);
    downName.value = "flow.json" // set name for flow
    await DelayTimer(50);
    downUrl.value = newUrl;
    //console.log("downurl updated");
    // Simulate a click on the download link
    await DelayTimer(100);

    if (!smallScreen.value) {
      //console.log("Click Large")
      // document.getElementById("downRefLg").click()
      flowLinkLg.value.click();
    } else {
      //console.log("Click Small")
      // document.getElementById("downRefSm").click()
      flowLinkSm.value.click();
    }
    // flowLink.value.click();
  } catch (e) {
    console.log("Failed: ", (e as Error).message);
    return "/";
  }
};


// tooltips
const tooltipsOpen = ref(false);
const closeTooltips = () => {
  tooltipsOpen.value = false;
};
const openTooltips = () => {
  tooltipsOpen.value = true;
};
const toggleTooltips = () => {
  tooltipsOpen.value = !tooltipsOpen.value;
  console.log("Toggle:", tooltipsOpen);
};

// data upload
const dataFileInput = ref<any>(null); // button id
const dataFileTarget = ref<any>(null); // instance

async function handleDataUpload(event: Event) {
  const files = await (event.target as HTMLInputElement).files;
  // call upload function
  await dataFileTarget.value.upload(files);
}

// data download
const dataDownLoad = ref();

async function downloadData(instance: DcNode) {
  // find source node via port A. assume we are on display node
  // with single input
  const src = instance.signals;
  if (src.length == 0) {
    alert("No data available");
    return;
  }
  // get first src
  const srcId = src[0].signal.split("-")[1];
  // read data
  if (!providers.exists(srcId)) throw new Error("Invalid ID");
  const dt = providers.getDataById(srcId);
  const meta = providers.getMeta(srcId);
  console.log("Meta:",meta)
  let df
  let contentType, dData, blob
  switch (meta.storagetype) {
    case StorageTypes.DATAFRAME:
      df = new DcNode.dfd.DataFrame(dt);
      // we can send csv or json
      try {
        // use selected node for filename
        DcNode.dfd.toCSV(df, {
          fileName: "datencafe-" + String(instance.id) + ".csv",
          download: true,
        });
      } catch (e) {
        alert("Sorry, download failed: " + String(e));
        return;
      }
      break;

      case StorageTypes.FEATURESET:
        try {
          contentType = 'application/json'
          dData = JSON.stringify(dt, null, 2)
          console.log("dt:",dData)
          blob = new Blob([dData], { type: contentType })
          downName.value = "datencafe-" + srcId + ".geojson" // set name for download
          downUrl.value = window.URL.createObjectURL(blob)
          await DelayTimer(100);
          if (!smallScreen.value) {
            flowLinkLg.value.click();
          } else {
            flowLinkSm.value.click();
          }
        } catch (e) {
          alert("Sorry, download failed: " + String(e));
          return;
        }
      break;
    default:
      alert("Storagetype not implemented for download: " + meta.storagetype);
      return;
  }
}

// download ifram stuff
const wrapIframe = ref();
const iframeUrl = ref();
const showIframe = ref(false);
const linkIframe = ref();
const closeIframe = () => {
  showIframe.value = false;
  iframeUrl.value = "";
};
const openIframe = async (url: string) => {
  console.log("Toggle iframe, ", url);
  if (url == "") {
    showIframe.value = false;
  } else {
    iframeUrl.value = url;
    showIframe.value = true;
    await DelayTimer(200);
    linkIframe.value.click();
  }
  await DelayTimer(500);
  return;
};

// settings
const openSettings = () => {
  console.log("Settings");
};
</script>

<template>
  <div style="display: none !important">
    <input
      ref="dataFileInput"
      type="file"
      style="display: none"
      @change="handleDataUpload"
    />
    <button>Upload File</button>
  </div>
  <div style="display: none !important">
    <a
      ref="dataDownLoad"
      href="#"
      download="datencafe.csv"
      style="display: none"
    ></a>
  </div>
  <div ref="wrapIframe" style="display: none !important">
    <div v-if="showIframe">
      <a :href="iframeUrl" download target="_blank" ref="linkIframe"></a>
    </div>
  </div>
  <div ref="flowWrap" class="wrap">
    <input
      ref="fileInput"
      type="file"
      style="display: none"
      @change="handleFlowUpload"
    />
    <a
      ref="scrotDown"
      style="display: none"
      :href="scrotData ?? undefined"
      download="flow.png"
    ></a>

    <div v-if="!smallScreen" class="toolbar">
      <div id="helpRef" class="tb-actions start hide-sm-down question">
        <va-button preset="secondary" aria-label="tooltips" @click="toggleTooltips">
          <font-awesome-icon
            :icon="['fas', 'question']"
            size="2x"
            class="toolbtn"
          />
        </va-button>
      </div>
      <div class="tb-actions start hide-sm-down question">
        <va-dropdown
          v-model="settingsOpen"
          :trigger="'none'"
          placement="bottom-start"
          :close-on-content-click="false"
          @close="settingsClosed"
        >
          <template #anchor>
            <va-button id="settingsRef" preset="secondary" aria-label="settings" @click="openSettingsPop">
              <font-awesome-icon
                :icon="['fas', 'gear']"
                size="2x"
                class="toolbtn"
              />
            </va-button>
          </template>
          <div class="pop-panel">
            <SettingsPopover signal="popUp" @dismiss="handleSettingsDismiss($event)" />
          </div>
        </va-dropdown>
      </div>

      <div class="tb-actions start">
        <va-button preset="secondary" aria-label="zoom fit" @click="zoomFit">
          <font-awesome-icon
            :icon="['fas', 'expand']"
            size="2x"
            class="toolbtn"
          />
        </va-button>
      </div>

      <div class="tb-actions start">
        <va-dropdown
          v-model="storyOpen"
          :trigger="'none'"
          placement="bottom-start"
          :close-on-content-click="false"
          @close="storyClosed"
        >
          <template #anchor>
            <va-button id="storyRef" preset="secondary" aria-label="story" @click="openStoryPop">
              <font-awesome-icon
                :icon="['fas', 'pen-to-square']"
                size="2x"
                class="toolbtn"
              />
            </va-button>
          </template>
          <div class="pop-panel">
            <StoryPop signal="popUp" @dismiss="handleStoryDismiss($event)" />
          </div>
        </va-dropdown>
      </div>
      <div class="tb-actions start">
        <va-button preset="secondary" aria-label="pdf" :disabled="false" @click="htmlDocs">
          <font-awesome-icon
            :icon="['fas', 'file-pdf']"
            size="2x"
            class="toolbtn"
          />
        </va-button>
      </div>
      <div class="tb-actions start">
        <va-button preset="secondary" aria-label="screenshot" :disabled="nodeList.length == 0" @click="screenShot">
          <font-awesome-icon
            :icon="['fas', 'image']"
            size="2x"
            class="toolbtn"
          />
        </va-button>
      </div>
      <div class="tb-actions end">
        <va-button preset="secondary" aria-label="clear flow" :disabled="nodeList.length == 0" @click="clearFlow">
          <font-awesome-icon
            :icon="['fas', 'trash-can']"
            size="2x"
            class="toolbtn"
          />
        </va-button>
      </div>
      <div class="tb-actions end">
        <va-button preset="secondary" aria-label="download flow" :disabled="nodeList.length == 0" @click="generateFlowUrl">
          <font-awesome-icon
            :icon="['fas', 'download']"
            size="2x"
            class="toolbtn"
          />
        </va-button>
        <a
          style="display: none !important"
          id="downRefLg"
          ref="flowLinkLg"
          :download="downName"
          :href="downUrl"
        >
        </a>
      </div>
      <div class="tb-actions end">
        <va-button preset="secondary" aria-label="upload flow" :disabled="nodeList.length > 0" @click="loadFlow">
          <font-awesome-icon
            :icon="['fas', 'upload']"
            size="2x"
            class="toolbtn"
          />
        </va-button>
      </div>
      <div class="tb-actions end">
        <va-button id="newRef" preset="secondary" aria-label="new node" @click="newNode">
          <font-awesome-icon
            :icon="['fas', 'wand-magic-sparkles']"
            size="2x"
            class="toolbtn"
          />
        </va-button>
      </div>
    </div>
    <div v-if="smallScreen" class="toolbar-sm">
      <div class="tb-actions start question_sm">
        <va-button id="helpRef" preset="secondary" aria-label="tooltips" @click="toggleTooltips">
          <font-awesome-icon
            :icon="['fas', 'question']"
            size="xs"
            class="toolbtn"
          />
        </va-button>
      </div>

      <div class="tb-actions start">
        <va-dropdown
          v-model="settingsOpen"
          :trigger="'none'"
          placement="bottom-start"
          :close-on-content-click="false"
          @close="settingsClosed"
        >
          <template #anchor>
            <va-button id="settingsRef" preset="secondary" aria-label="settings" @click="openSettingsPop">
              <font-awesome-icon
                :icon="['fas', 'gear']"
                size="xs"
                class="toolbtn"
              />
            </va-button>
          </template>
          <div class="pop-panel">
            <SettingsPopover signal="popUp" @dismiss="handleSettingsDismiss($event)" />
          </div>
        </va-dropdown>
      </div>

      <div class="tb-actions start">
        <va-button preset="secondary" aria-label="zoom fit" @click="zoomFit">
          <font-awesome-icon
            :icon="['fas', 'expand']"
            size="xs"
            class="toolbtn"
          />
        </va-button>
      </div>

      <div class="tb-actions start">
        <va-dropdown
          v-model="storyOpen"
          :trigger="'none'"
          placement="bottom-start"
          :close-on-content-click="false"
          @close="storyClosed"
        >
          <template #anchor>
            <va-button id="storyRef" preset="secondary" aria-label="story" @click="openStoryPop">
              <font-awesome-icon
                :icon="['fas', 'pen-to-square']"
                size="xs"
                class="toolbtn"
              />
            </va-button>
          </template>
          <div class="pop-panel">
            <StoryPop signal="popUp" @dismiss="handleStoryDismiss($event)" />
          </div>
        </va-dropdown>
      </div>

      <div class="tb-actions start">
        <va-button preset="secondary" aria-label="pdf" :disabled="false" @click="htmlDocs">
          <font-awesome-icon
            :icon="['fas', 'file-pdf']"
            size="xs"
            class="toolbtn"
          />
        </va-button>
      </div>

      <div class="tb-actions start">
        <va-button preset="secondary" aria-label="screenshot" :disabled="nodeList.length == 0" @click="screenShot">
          <font-awesome-icon
            :icon="['fas', 'image']"
            size="xs"
            class="toolbtn"
          />
        </va-button>
      </div>
      <div class="tb-actions end">
        <va-button preset="secondary" aria-label="clear flow" :disabled="nodeList.length == 0" @click="clearFlow">
          <font-awesome-icon
            :icon="['fas', 'trash-can']"
            size="xs"
            class="toolbtn"
          />
        </va-button>
      </div>
      <div class="tb-actions end">
        <va-button preset="secondary" aria-label="download flow" :disabled="nodeList.length == 0" @click="generateFlowUrl">
          <font-awesome-icon
            :icon="['fas', 'download']"
            size="xs"
            class="toolbtn"
          />
        </va-button>
        <a
          style="display: none !important"
          id="downRefSm"
          ref="flowLinkSm"
          :download="downName"
          :href="downUrl"
        >
        </a>
      </div>
      <div class="tb-actions end">
        <va-button preset="secondary" aria-label="upload flow" :disabled="nodeList.length > 0" @click="loadFlow">
          <font-awesome-icon
            :icon="['fas', 'upload']"
            size="xs"
            class="toolbtn"
          />
        </va-button>
      </div>
      <div class="tb-actions end">
        <va-button id="newRef" preset="secondary" aria-label="new node" @click="newNode">
          <font-awesome-icon
            :icon="['fas', 'wand-magic-sparkles']"
            size="xs"
            class="toolbtn"
          />
        </va-button>
      </div>
    </div>

    <div class="flow" ref="theFlow"></div>
    <span class="flow-anchor" aria-hidden="true"></span>
  </div>

  <va-dropdown
    v-model="tooltipsOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-click-outside="false"
    anchor-selector="#settingsRef"
  >
    <div class="pop-tip">{{ $t("flow.tooltip.settings") }}</div>
  </va-dropdown>
  <va-dropdown
    v-model="tooltipsOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-click-outside="false"
    anchor-selector="#fitRef"
  >
    <div class="pop-tip">{{ $t("flow.tooltip.fit") }}</div>
  </va-dropdown>
  <va-dropdown
    v-model="tooltipsOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-click-outside="false"
    anchor-selector="#storyRef"
  >
    <div class="pop-tip">{{ $t("flow.tooltip.story") }}</div>
  </va-dropdown>
  <va-dropdown
    v-model="tooltipsOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-click-outside="false"
    anchor-selector="#pdfRef"
  >
    <div class="pop-tip">{{ $t("flow.tooltip.pdf") }}</div>
  </va-dropdown>
  <va-dropdown
    v-model="tooltipsOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-click-outside="false"
    anchor-selector="#captureRef"
  >
    <div class="pop-tip">{{ $t("flow.tooltip.capture") }}</div>
  </va-dropdown>
  <va-dropdown
    v-model="tooltipsOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-click-outside="false"
    anchor-selector="#trashRef"
  >
    <div class="pop-tip">{{ $t("flow.tooltip.trash") }}</div>
  </va-dropdown>
  <va-dropdown
    v-model="tooltipsOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-click-outside="false"
    anchor-selector="#downRef"
  >
    <div class="pop-tip">{{ $t("flow.tooltip.down") }}</div>
  </va-dropdown>
  <va-dropdown
    v-model="tooltipsOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-click-outside="false"
    anchor-selector="#upRef"
  >
    <div class="pop-tip">{{ $t("flow.tooltip.up") }}</div>
  </va-dropdown>
  <va-dropdown
    v-model="tooltipsOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-click-outside="false"
    anchor-selector="#newRef"
  >
    <div class="pop-tip">{{ $t("flow.tooltip.new") }}</div>
  </va-dropdown>

  <va-dropdown
    v-model="sketchOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-content-click="false"
    anchor-selector=".flow-anchor"
    @close="sketchClosed"
  >
    <div class="pop-panel">
      <SketchPop signal="popUp" @dismiss="handleSketchDismiss($event)" />
    </div>
  </va-dropdown>
  <va-dropdown
    v-model="camOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-content-click="false"
    anchor-selector=".flow-anchor"
    @close="camClosed"
  >
    <div class="pop-panel">
      <CamPop signal="popUp" @dismiss="handleCamDismiss($event)" />
    </div>
  </va-dropdown>
  <va-dropdown
    v-model="cfgValueOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-content-click="false"
    :close-on-click-outside="false"
    anchor-selector=".flow-anchor"
    @close="cfgValueClosed"
  >
    <div class="pop-panel">
      <CfgValuePop :key="cfgValueKey" signal="popUp" :options="cfgValueOptions" />
    </div>
  </va-dropdown>
  <va-dropdown
    v-model="cfgSelectOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-content-click="false"
    :close-on-click-outside="false"
    anchor-selector=".flow-anchor"
    @close="cfgSelectClosed"
  >
    <div class="pop-panel">
      <CfgSelectPop :key="cfgSelectKey" signal="popUp" :options="cfgSelectOptions" />
    </div>
  </va-dropdown>
  <va-dropdown
    v-model="cfgMixedOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-content-click="false"
    :close-on-click-outside="false"
    anchor-selector=".flow-anchor"
    @close="cfgMixedClosed"
  >
    <div class="pop-panel">
      <CfgMixedPop :key="cfgMixedKey" signal="popUp" :options="cfgMixedOptions" />
    </div>
  </va-dropdown>
  <va-dropdown
    v-model="ctxOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-content-click="false"
    anchor-selector=".flow-anchor"
    @close="ctxClosed"
  >
    <div class="pop-panel">
      <CtxPopover signal="popUp" :options="ctxChoices" />
    </div>
  </va-dropdown>
  <va-dropdown
    v-model="inputselOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-content-click="false"
    anchor-selector=".flow-anchor"
    @close="inputselClosed"
  >
    <div class="pop-panel">
      <InputselPopover msg="Select Input" signal="popUp" :ports="inputselPorts" />
    </div>
  </va-dropdown>
  <va-dropdown
    v-model="nodeOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-content-click="false"
    anchor-selector="#newRef"
    @close="nodeClosed"
  >
    <div class="pop-panel">
      <NodesPopover msg="Select Input" signal="popUp" @dismiss="handleNodeDismiss($event)" />
    </div>
  </va-dropdown>
  <va-dropdown
    v-model="importOpen"
    :trigger="'none'"
    placement="bottom-start"
    :close-on-content-click="false"
    :close-on-click-outside="false"
    anchor-selector=".flow-anchor"
    @close="importClosed"
  >
    <div class="pop-panel">
      <ImportPopover msg="Select Option" :dt="importDt" @dismiss="handleImportDismiss($event)" />
    </div>
  </va-dropdown>
</template>

<style scoped>
.pop-panel {
  background-color: var(--dc-bg);
  border: 1px solid var(--dc-border);
  border-radius: 0.25rem;
  padding: 0.25rem;
  box-shadow: 0 0.25rem 0.5rem rgba(0, 0, 0, 0.12);
}

.pop-tip {
  background-color: var(--dc-bg-alt);
  border-radius: 8px;
  line-height: 1rem;
  overflow: clip;
  padding: 1rem;
}

.wrap {
  position: relative;
  background-color: var(--dc-bg-alt);
  height: 100%;
}

.toolbar {
  background: var(--dc-bg-alt);
  position: absolute;
  top: 0;
  left: 0;
  z-index: 10;
  max-width: 34rem;
  border: 3px solid var(--dc-border);
  display: flex;
  align-items: center;
}

.toolbar-sm {
  background: #fff;
  color: #000;
  position: absolute;
  top: 0;
  left: 0;
  z-index: 10;
  max-width: 22rem;
  border: 3px solid #000;
  display: flex;
  align-items: center;
}
.toolbar-sm > div {
  background: #fff;
}

.tb-actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.tb-actions.start {
  margin-right: 0.25rem;
}

.tb-actions.end {
  margin-left: auto;
}

.flow-anchor {
  position: absolute;
  left: 50%;
  top: 45%;
  width: 1px;
  height: 1px;
  pointer-events: none;
}

.question {
  margin-right: 1rem;
}

.question_sm {
  margin-right: .2rem;
}

.flow {
  background: #fff;
  width: 100%;
  min-width: 300px;
  height: 100%;
  min-height: 300px;
  display: block;
}

.node {
  color: #f00;
}

.edge {
  color: #00f;
}

.t1 {
  display: none;
}
</style>

<style>

.t1 {
  display: none;
}

.flow canvas {
  left: 0;
}

.ctx-menu {
  background-color: #422;
  padding: 3px;
}

.ctx-item {
  background-color: #f0f;
  padding: 3px;
  margin: 3px;
}
</style>

<style>
</style>
