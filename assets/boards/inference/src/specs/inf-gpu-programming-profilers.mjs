// Which profiler when: find the gap first, then zoom into one kernel.
const els = [
  { type: 'title', text: 'Profiling: find WHERE first, then ask WHY' },
  { type: 'box', x: 60, y: 150, w: 540, h: 300, color: 'blue', text: 'torch.profiler\n\nWhich ops and kernels\ntake the time?\nWhere is the GPU idle?\n(free, works on Colab)', size: 26 },
  { type: 'box', x: 690, y: 150, w: 540, h: 300, color: 'yellow', text: 'Nsight Systems (nsys)\n\nWhole process over time:\nCPU threads, CUDA API,\nkernels, copies, NCCL', size: 26 },
  { type: 'box', x: 1320, y: 150, w: 540, h: 300, color: 'pink', text: 'Nsight Compute (ncu)\n\nWhy is THIS ONE\nkernel slow? Memory or\ncompute? Occupancy?', size: 26 },
  { type: 'arrow', x1: 610, y1: 300, x2: 680, y2: 300, color: 'grey' },
  { type: 'arrow', x1: 1240, y1: 300, x2: 1310, y2: 300, color: 'grey', label: 'pick 1', lx: 1275, ly: 250 },
  { type: 'text', x: 645, y: 520, text: 'Step 1: find the gap or the slow kernel (a wide-angle camera)', color: 'blue', size: 26, align: 'center' },
  { type: 'text', x: 1590, y: 520, text: 'Step 2: zoom in (a microscope)', color: 'pink', size: 26, align: 'center' },
  { type: 'box', x: 60, y: 640, w: 1800, h: 110, color: 'red', text: 'Beginner mistake: ncu on a whole serving process. It replays every kernel tens of times. The run takes hours.', size: 27 },
  { type: 'text', x: 60, y: 810, text: 'Kitchen: first watch the whole kitchen on CCTV to see who stands still. Then time one cook with a stopwatch.', color: 'white', size: 26 },
];
export default { height: 860, elements: els };
