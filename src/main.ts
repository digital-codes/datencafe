
import { createApp } from 'vue'
import App from './App.vue'
import router from './router';

import 'vuestic-ui/css';
import { createVuestic } from 'vuestic-ui';

/* Theme tokens + layout primitives + legacy ion variable aliases */
import './theme/theme.css';
import './theme/legacy-ion.css';
import './theme/layout.css';
import './theme/material-icons.css';

/* import the fontawesome core */
import { library } from '@fortawesome/fontawesome-svg-core'

/* import font awesome icon component */
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'

/* import specific icons */
import { faUserSecret } from '@fortawesome/free-solid-svg-icons'
import { faTwitter } from '@fortawesome/free-brands-svg-icons'
import { faMugHot } from '@fortawesome/free-solid-svg-icons'
import { faCoffee } from '@fortawesome/free-solid-svg-icons/faCoffee'
import { faCaretRight } from '@fortawesome/free-solid-svg-icons'
import { faArrowRight } from '@fortawesome/free-solid-svg-icons/faArrowRight'
import { faArrowLeft } from '@fortawesome/free-solid-svg-icons/faArrowLeft'
import { faArrowUp } from '@fortawesome/free-solid-svg-icons'
import { faArrowDown } from '@fortawesome/free-solid-svg-icons'
import { faAngleUp } from '@fortawesome/free-solid-svg-icons'
import { faAngleDown } from '@fortawesome/free-solid-svg-icons'
import { faGlobe } from '@fortawesome/free-solid-svg-icons/faGlobe'
import { faLanguage } from '@fortawesome/free-solid-svg-icons/faLanguage'
import { faGraduationCap } from '@fortawesome/free-solid-svg-icons/faGraduationCap'
import { faBookOpen } from '@fortawesome/free-solid-svg-icons/faBookOpen'
import { faBook } from '@fortawesome/free-solid-svg-icons/faBook'
import { faUser } from '@fortawesome/free-solid-svg-icons/faUser'
import { faSun } from '@fortawesome/free-solid-svg-icons/faSun'
import { faMoon } from '@fortawesome/free-solid-svg-icons/faMoon'
import { faImage } from '@fortawesome/free-solid-svg-icons/faImage'
import { faCartShopping } from '@fortawesome/free-solid-svg-icons/faCartShopping'
import { faUserSlash } from '@fortawesome/free-solid-svg-icons/faUserSlash'
import { faBookAtlas } from '@fortawesome/free-solid-svg-icons/faBookAtlas'
import { faHatWizard } from '@fortawesome/free-solid-svg-icons/faHatWizard'
import { faWandMagicSparkles } from '@fortawesome/free-solid-svg-icons/faWandMagicSparkles'
import { faExpand } from '@fortawesome/free-solid-svg-icons/faExpand'
import { faMagnifyingGlass } from '@fortawesome/free-solid-svg-icons'
import { faMagnifyingGlassMinus } from '@fortawesome/free-solid-svg-icons/faMagnifyingGlassMinus'
import { faMagnifyingGlassPlus } from '@fortawesome/free-solid-svg-icons/faMagnifyingGlassPlus'
import { faRocket } from '@fortawesome/free-solid-svg-icons/faRocket'
import { faStar } from '@fortawesome/free-solid-svg-icons/faStar'
import { faTrashCan } from '@fortawesome/free-solid-svg-icons/faTrashCan'
import { faReceipt } from '@fortawesome/free-solid-svg-icons/faReceipt'
import { faDownload } from '@fortawesome/free-solid-svg-icons/faDownload'
import { faUpload } from '@fortawesome/free-solid-svg-icons/faUpload'
import { faQuestion } from '@fortawesome/free-solid-svg-icons/faQuestion'
import { faChartArea } from '@fortawesome/free-solid-svg-icons/faChartArea'
import { faDiagramProject } from '@fortawesome/free-solid-svg-icons/faDiagramProject'

import { faFilePdf } from '@fortawesome/free-solid-svg-icons/faFilePdf'
import { faInfo } from '@fortawesome/free-solid-svg-icons/faInfo'
import { faMessage } from '@fortawesome/free-solid-svg-icons/faMessage'
import { faComment } from '@fortawesome/free-solid-svg-icons/faComment'
import { faList } from '@fortawesome/free-solid-svg-icons/faList'
import { faListCheck } from '@fortawesome/free-solid-svg-icons/faListCheck'
import { faTag } from '@fortawesome/free-solid-svg-icons/faTag'
import { faTags } from '@fortawesome/free-solid-svg-icons/faTags'
import { faHeading } from '@fortawesome/free-solid-svg-icons/faHeading'
import { faTimeline } from '@fortawesome/free-solid-svg-icons/faTimeline'
import { faNewspaper } from '@fortawesome/free-solid-svg-icons/faNewspaper'
import { faPenToSquare } from '@fortawesome/free-solid-svg-icons/faPenToSquare'

import { faRecycle } from '@fortawesome/free-solid-svg-icons'
import { faPeopleRoof } from '@fortawesome/free-solid-svg-icons'
import { faCloudSunRain } from '@fortawesome/free-solid-svg-icons'
import { faMicroscope } from '@fortawesome/free-solid-svg-icons'
import { faBookMedical } from '@fortawesome/free-solid-svg-icons'
import { faLeaf } from '@fortawesome/free-solid-svg-icons'
import { faGear } from '@fortawesome/free-solid-svg-icons'
import { faLock } from '@fortawesome/free-solid-svg-icons'
import { faLockOpen } from '@fortawesome/free-solid-svg-icons'
import { faVideo } from '@fortawesome/free-solid-svg-icons'
import { faPencil } from '@fortawesome/free-solid-svg-icons'
import { faBars } from '@fortawesome/free-solid-svg-icons/faBars'
import { faXmark } from '@fortawesome/free-solid-svg-icons/faXmark'
import { faArrowRotateLeft } from '@fortawesome/free-solid-svg-icons/faArrowRotateLeft'
import { faPaperPlane } from '@fortawesome/free-solid-svg-icons/faPaperPlane'
import { faRobot } from '@fortawesome/free-solid-svg-icons/faRobot'
import { faStop } from '@fortawesome/free-solid-svg-icons/faStop'
import { faCircleCheck } from '@fortawesome/free-solid-svg-icons/faCircleCheck'

/* add icons to the library */
library.add(faUserSecret, faTwitter, faMugHot, faCoffee,faCaretRight)
library.add(faBars, faXmark)
library.add(faArrowUp,faArrowDown,faArrowLeft,faArrowRight,faAngleUp,faAngleDown)
library.add(faGlobe, faLanguage, faGraduationCap, faBookOpen, faBookAtlas)
library.add(faBook, faUser, faUserSlash, faHatWizard, faWandMagicSparkles)
library.add(faSun, faMoon, faCartShopping, faChartArea,faDiagramProject)
library.add(faRocket, faStar, faReceipt, faDownload, faUpload,faTrashCan)
library.add(faMagnifyingGlassPlus, faMagnifyingGlassMinus, faExpand,faImage,faQuestion)
library.add(faList, faListCheck, faTag, faTags, faHeading, faTimeline, faNewspaper)
library.add(faPenToSquare, faInfo, faMessage,faComment,faFilePdf)
library.add(faRecycle,faPeopleRoof,faCloudSunRain,faMicroscope,faBookMedical,faLeaf)
library.add(faGear, faLock, faLockOpen,faVideo,faPencil)
library.add(faMagnifyingGlass)
library.add(faArrowRotateLeft, faPaperPlane)
library.add(faRobot, faStop)
library.add(faCircleCheck)

// pinia
import { createPinia  } from 'pinia'
const pinia = createPinia()

// localisation
import i18n from "./i18n"

const app = createApp(App)

app.use(pinia)

app.component('font-awesome-icon', FontAwesomeIcon)

app.use(i18n)

app.use(createVuestic({
  config: {
    /* teleport every VaDropdown (and VaSelect/VaPopover/VaMenu on top of
       it) into #va-popover-layer so the popover layer — not Vuestic's
       tiny inline open-stack z-index — decides their altitude
       (theme.css z-index ladder) */
    components: {
      VaDropdown: { teleport: '#va-popover-layer' },
    },
    colors: {
      currentPresetName: 'light',
      presets: {
        light: {
          primary: '#3880ff',
          secondary: '#3dc2ff',
          info: '#3dc2ff',
          success: '#2dd36f',
          warning: '#ffc409',
          danger: '#eb445a',
          backgroundPrimary: '#ffffff',
          backgroundSecondary: '#f4f5f8',
          backgroundElement: '#f4f5f8',
          backgroundBorder: '#d7d8da',
          textPrimary: '#222428',
          textInverted: '#ffffff',
          shadow: 'rgba(0,0,0,0.12)',
          focus: '#3880ff',
          transparent: '#ffffff00',
        },
        dark: {
          primary: '#428cff',
          secondary: '#50c8ff',
          info: '#50c8ff',
          success: '#2fdf75',
          warning: '#ffd534',
          danger: '#ff4961',
          backgroundPrimary: '#121212',
          backgroundSecondary: '#1e2023',
          backgroundElement: '#1e2023',
          backgroundBorder: '#2a2a2c',
          textPrimary: '#f4f5f8',
          textInverted: '#121212',
          shadow: 'rgba(0,0,0,0.4)',
          focus: '#428cff',
          transparent: '#ffffff00',
        },
      },
    },
  },
}))

app.use(router);

router.isReady().then(() => {
  app.mount('#app');
});

// PWA offline shell (split-01): register the service worker in production
// builds only — dev mode must never serve cached chunks (the long-lived
// vite sessions run through the plain dev server)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((e) =>
      console.log('service worker registration skipped:', String(e))
    );
  });
}
