<template>
  <div class="dc-pad storyPop">
    <p>Sketch</p>
    <div style="padding:10px;" >
      <canvas ref="cv" @mousedown="startDrawing" @mousemove="drawShape" @mouseup="stopDrawing"></canvas>      
    </div>
    <div>
      <!-- 
      <img ref="img" :src="imgSrc"/>
      -->
      <canvas ref="ocv"></canvas>      
    </div>
    <va-button @click="saveImage">Save</va-button>
    <va-button @click="clearDrawing">Clear</va-button>
    <va-button @click="close">{{$t("flow.cfg.close")}}</va-button>

</div>
</template>

<script lang="ts" setup>
/**
 * handles multiple options
 * returns single item on update  
 * teminates on close (no data)
 * 
 */ 
import { ref, onMounted } from "vue"

import eventBus from '@/services/eventBus';

import { UserStore, UserInfo } from '@/services/UserStore'
const userStore = UserStore();

import { useI18n } from 'vue-i18n'
const { t, locale } = useI18n({ useScope: 'global' })

import { DataFrame, toJSON } from "danfojs/dist/danfojs-browser/src";
import * as tf from "@tensorflow/tfjs";
import type { Tensor3D } from "@tensorflow/tfjs";


// -----------------
const cv = ref()
const ocv = ref()
const img = ref()
const imgSrc = ref("")

const isDrawing = ref(false)
const currentX = ref(0)
const currentY = ref(0)

const props = defineProps({
  signal: String,
  open: { type: Boolean, default: true },
})

const emit = defineEmits<{ (e: "dismiss", payload?: unknown): void }>()

const startDrawing = (event: MouseEvent) => {
  isDrawing.value = true;
  currentX.value = event.offsetX;
  currentY.value = event.offsetY;
};

const drawShape = (event: MouseEvent) => {
  if (!isDrawing.value) return;
  // check bounds. @blur and @onfocusout not working
  const canvas = event.target as HTMLCanvasElement;
  const w = canvas.width
  const h = canvas.height
  const x = event.offsetX
  const y = event.offsetY
  if ((x < 2) || (x > (w - 2)) || (y < 2) || (y > (h - 2))) {
    stopDrawing()
    return
  }

  const context = canvas.getContext('2d')!;

  context.strokeStyle = 'black';
  context.lineWidth = 6;

  context.beginPath();
  context.moveTo(currentX.value, currentY.value);
  context.lineTo(event.offsetX, event.offsetY);
  context.stroke();

  currentX.value = event.offsetX;
  currentY.value = event.offsetY;
};

const stopDrawing = () => {
  isDrawing.value = false;
  saveImage()
};

const clearDrawing = () => {
  isDrawing.value = false;
  const canvas = cv.value
  const context = canvas.getContext('2d');
  context.clearRect(0, 0, canvas.width, canvas.height)
  saveImage()
};

const saveImage = async () => {
  const canvas = cv.value
  /* write to image. works, but not needed
  const image = canvas.toDataURL();
  imgSrc.value = await image
  */
  // tf convert
  const context = await canvas.getContext('2d');
  const imgData = await context.getImageData(0, 0, canvas.width, canvas.height);
  // Create a Tensor from the image data
  const tensor = await tf.browser.fromPixelsAsync(imgData,4); // include alpha with 4 channels
  // Print the shape of the Tensor
  // console.log("input",tensor.shape);

  /* works, but not needed
  // Slice the tensor to extract the alpha channel
  const alpha = await tf.slice(tensor, [0, 0, 3], [-1, -1, 1]);
  console.log("alfa",alpha.shape);

  const rgbTensor = await tf.image.grayscaleToRGB(alpha)
  console.log("rgb",rgbTensor.shape);
  */

  /*
  // Load an image from a URL
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = "https://example.com/image.jpg";
  */

  // Define the desired output size
  const outputSize = [96,64];

  // Resample the tensor to the desired output size
  // NB: size is height first!
  const resampled = await tf.image.resizeBilinear(tensor as unknown as Tensor3D, [outputSize[1],outputSize[0]],true);
  // Normalize the tensor
  const normalized = await resampled.div(tf.scalar(255));
 
  // Convert the tensor to a 2D array and create an image data object
  const data = await tf.browser.toPixels(normalized as unknown as Tensor3D);
  const imageData = new ImageData(new Uint8ClampedArray(data), outputSize[0], outputSize[1]);

  // Display the image data
  const ocanvas = ocv.value
  ocanvas.width = outputSize[0];
  ocanvas.height = outputSize[1];
  const octx = ocanvas.getContext('2d');
  octx.putImageData(imageData, 0, 0);
 

  // Dispose of the tensors to free up memory
  tensor.dispose();
  resampled.dispose();
  /*
  normalized.dispose();
  reshaped.dispose();
  scaled.dispose();
  */
};


// -----------------



onMounted(() => {
  cv.value.width = 200;
  cv.value.height = 200;
  })

  const close = async () => {
  //console.log('close')
  await eventBus.emit(props.signal!, {"id":"close"});
  emit("dismiss", {"id":"close"});
}

</script>


<style scoped>
.dc-pad {
  padding: 1rem;
}

div {
  display:block;
  text-align:center;
}
canvas {
  border: 2px solid var(--dc-primary);
}
img {
  border: 2px solid var(--dc-secondary);
}

.storyPop {
  margin: 5px;
  min-width: 300px;
  max-height: calc(80vh - 20px);
  width: fit-content;
  overflow-y: auto;
}

</style>
