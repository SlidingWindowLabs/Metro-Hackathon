import { tourStrings } from './strings'

export const requestSteps = [
  {target:'[data-tour="part"]', title:tourStrings.partTitle, description:tourStrings.part},
  {target:'[data-tour="photo"]', title:tourStrings.photoTitle, description:tourStrings.photo},
  {target:'[data-tour="deadline"]', title:tourStrings.deadlineTitle, description:tourStrings.deadline},
  {target:'[data-tour="submit"]', title:tourStrings.submitTitle, description:tourStrings.submit},
]

export const opsSteps = [
  {target:'[data-tour="queue-filter"]', title:tourStrings.statusTitle, description:tourStrings.status},
  {target:'[data-tour="queue-row"]', title:tourStrings.rowTitle, description:tourStrings.row},
  {target:'[data-tour="ops-metrics"]', title:tourStrings.metricsTitle, description:tourStrings.metrics},
  {target:'[data-tour="metrics-range"]', title:tourStrings.rangeTitle, description:tourStrings.range},
]
