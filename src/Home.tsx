import { strings } from './strings'
import { ArrowRight } from 'lucide-react'
import GearAssembly from './GearAssembly'
import { Link, Shell, primary } from './ui'

export default function Home() {
  return <Shell wide>
    <section className="mx-auto w-full max-w-[1352px] px-5 py-8 sm:py-12 lg:px-8 lg:py-16">
      <div className="grid border border-line bg-on-yellow text-paper lg:grid-cols-[1.02fr_1fr]">
        <div className="flex flex-col items-start justify-center px-6 py-12 sm:p-12 xl:p-16">
          <h1 className="max-w-[8.8em] font-display text-[clamp(2.6rem,5.9vw,6.1rem)] leading-[.96] tracking-[-.065em]">{strings.need_a_spare_part_urgently}</h1>
          <p className="mt-6 max-w-[29ch] text-base leading-relaxed sm:text-lg">{strings.tell_us_what_you_need_so}</p>
          <Link to="/new" test="home-request-cta" className={primary+' mt-8 !min-h-12 !px-5 hover:!shadow-[4px_4px_0_var(--color-paper)]'}>{strings.request_a_part}<ArrowRight size={18}/>
          </Link>
        </div>
        <div className="gear-grid grid items-center border-t border-line bg-paper p-4 sm:p-7 lg:border-t-0 lg:border-l">
          <GearAssembly/>
        </div>
      </div>
    </section>
  </Shell>
}
