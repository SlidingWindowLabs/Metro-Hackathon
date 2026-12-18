import { strings } from './strings'
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { card } from './ui'

type Point = { label:string; value:number; detail?:string }
const styles={tick:{fill:'var(--color-muted)',fontSize:12}, stroke:'var(--color-line)'}
const tooltip={contentStyle:{background:'var(--color-raised)',color:'var(--color-ink)',borderColor:'var(--color-line)',borderRadius:0},itemStyle:{color:'var(--color-ink)'},labelStyle:{color:'var(--color-ink)'}}

function Chart({title,unit,rows,line=false,color}:{title:string;unit:string;rows:Point[];line?:boolean;color:string}) {
  return <figure className={card+' min-w-0 !p-4'}>
    <figcaption className="text-lg font-semibold">{title}</figcaption>
    <p className="mb-4 text-sm text-muted">{unit}</p>
    {rows.length?<><div aria-hidden="true" className="h-56 min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        {line?<LineChart data={rows} accessibilityLayer={false}>
          <CartesianGrid stroke="var(--color-line)" strokeDasharray="2 5" vertical={false}/>
          <XAxis {...styles} dataKey="label" minTickGap={22}/><YAxis {...styles} width={44}/>
          <Tooltip {...tooltip}/>
          <Line type="linear" dataKey="value" name={unit} dot={{r:4,fill:color,stroke:color}} stroke={color} strokeWidth={2} isAnimationActive={false}/>
        </LineChart>:<BarChart layout="vertical" data={rows} accessibilityLayer={false} margin={{right:12}}>
          <CartesianGrid stroke="var(--color-line)" strokeDasharray="2 5" horizontal={false}/>
          <XAxis {...styles} type="number" allowDecimals={false}/><YAxis {...styles} type="category" dataKey="label" width={118} interval={0}/>
          <Tooltip {...tooltip} cursor={{fill:'var(--color-hover)'}}/>
          <Bar dataKey="value" name={unit} fill={color} isAnimationActive={false}/>
        </BarChart>}
      </ResponsiveContainer>
    </div>
    <details>
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-link">{strings.view_chart_data}</summary>
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{title}</caption><thead><tr><th scope="col">{strings.entry}</th><th scope="col">{unit}</th></tr></thead>
        <tbody>{rows.map((row,index)=><tr key={`${row.label}-${index}`} className="border-t border-line">
          <th scope="row" className="py-2 pr-2 font-normal">{row.detail??row.label}</th>
          <td className="font-mono tabular-nums">{row.value}</td>
        </tr>)}</tbody>
      </table>
    </details></>:<p className="border-t border-line py-4 text-sm text-muted">{strings.no_data_in_this_selection}</p>}
  </figure>
}

export default function MetricsCharts({trend,status,supplier}:{trend:Point[];status:Point[];supplier:Point[]}) {
  return <section aria-label={strings.metrics_charts} className="grid gap-4 xl:grid-cols-2">
    <Chart title={strings.response_time_trend} unit={strings.minutes_to_first_confirmed_offer} rows={trend} line color="var(--color-chart-1)"/>
    <Chart title={strings.status_breakdown} unit={strings.requests_2} rows={status} color="var(--color-chart-2)"/>
    <Chart title={strings.supplier_comparison} unit={strings.confirmed_offers} rows={supplier} color="var(--color-chart-3)"/>
  </section>
}
