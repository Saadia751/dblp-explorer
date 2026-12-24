import { useEffect, useRef, useState } from 'react'
import * as d3 from 'd3'
import type { Graph, GraphNode } from '../api'
import { count, full } from '../lib/format'
import { Name } from './Page'

type Node = GraphNode & d3.SimulationNodeDatum
type Edge = { source: Node; target: Node; weight: number }

const LABEL_GAP = 13
/** Room at the bottom for the zoom buttons, so they never cover a person. */
const TOOLS = 40
const shortName = (name: string) => name.replace(/ \d{4}$/, '')
const byId = (value: unknown) => String(typeof value === 'object' && value ? (value as Node).id : value)

/** Lay out the network once, then scale it to fill the box. The center stays in the middle. */
function layout(graph: Graph, width: number, height: number, radius: (n: GraphNode) => number) {
  const nodes: Node[] = graph.nodes.map(n => ({ ...n, ...(n.id === graph.center_id ? { fx: 0, fy: 0 } : {}) }))
  const edges = graph.edges.map(e => ({ ...e })) as unknown as Edge[]
  d3.forceSimulation(nodes)
    .force('link', d3.forceLink<Node, any>(edges).id(n => n.id).distance(110))
    .force('charge', d3.forceManyBody().strength(-220))
    .force('collision', d3.forceCollide<Node>().radius(n => radius(n) + 10))
    .force('x', d3.forceX(0).strength(.05))
    .force('y', d3.forceY(0).strength(.05 * width / height))
    .stop()
    .tick(nodes.length > 150 ? 120 : 300)
  const reach = (axis: 'x' | 'y', size: number, pad: number) => (size / 2 - pad) / Math.max(1, ...nodes.map(n => Math.abs(n[axis] ?? 0)))
  const kx = Math.min(reach('x', width, 56), 2), ky = Math.min(reach('y', height, 34), 2)
  nodes.forEach(n => { n.x = width / 2 + (n.x ?? 0) * kx; n.y = height / 2 + (n.y ?? 0) * ky })
  return { nodes, edges }
}

/** Pick the names to show, closest coauthors first, leaving out any that would run into a circle or another name. */
function readableNames(nodes: Node[], order: string[], radius: (n: GraphNode) => number, width: number) {
  const nodeOf = new Map(nodes.map(n => [n.id, n]))
  const placed: { left: number; right: number; y: number }[] = []
  return new Set(order.filter((id, i) => {
    const n = nodeOf.get(id)
    if (!n) return false
    const half = shortName(n.name).length * 3.3 + 3
    const box = { left: n.x! - half, right: n.x! + half, y: n.y! + radius(n) + LABEL_GAP - 4 }
    const free = box.left > 0 && box.right < width
      && placed.every(p => p.right < box.left || p.left > box.right || Math.abs(p.y - box.y) > 14)
      && nodes.every(o => o === n || o.x! + radius(o) < box.left || o.x! - radius(o) > box.right || Math.abs(o.y! - box.y) > radius(o) + 6)
    if (free || i === 0) placed.push(box)
    return free || i === 0
  }))
}

/**
 * Coauthor network. Only grey and ink are used, because color means record type everywhere else.
 * Groups are shown by picking one from the list, which fades the rest.
 */
export function NetworkGraph({ graph, highlight = '', compact = false, onCenterNode }: { graph: Graph; highlight?: string; compact?: boolean; onCenterNode?: (id: string) => void }) {
  const svg = useRef<SVGSVGElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const zoom = useRef<d3.ZoomBehavior<SVGSVGElement, unknown>>(undefined)
  const [width, setWidth] = useState(0)
  const [group, setGroup] = useState<number>()
  const [selected, setSelected] = useState<string>()
  const [tip, setTip] = useState<{ title: string; lines: string[]; x: number; y: number }>()
  const height = compact ? 400 : width < 600 ? 460 : 580

  const shared = new Map<string, number>()
  graph.edges.forEach(e => {
    if (e.source === graph.center_id) shared.set(e.target, e.weight)
    if (e.target === graph.center_id) shared.set(e.source, e.weight)
  })
  const names = new Map(graph.nodes.map(n => [n.id, n.name]))

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])

  useEffect(() => { setGroup(undefined); setSelected(undefined); setTip(undefined) }, [graph])

  useEffect(() => {
    if (!svg.current || !width) return
    const root = d3.select(svg.current)
    root.selectAll('*').remove()
    const most = Math.max(1, ...shared.values())
    const size = d3.scaleSqrt().domain([0, most]).range([4, width < 600 ? 14 : 20])
    const radius = (n: GraphNode) => n.id === graph.center_id ? size(most) : size(shared.get(n.id) ?? 0)
    const thickness = d3.scaleSqrt().domain([1, d3.max(graph.edges, e => e.weight) ?? 1]).range([.75, 6])
    const { nodes, edges } = layout(graph, width, height - TOOLS, radius)

    // The rest show on hover, focus and in the table.
    const labelled = readableNames(nodes, [graph.center_id, ...[...shared].sort((a, b) => b[1] - a[1]).map(([id]) => id)], radius, width)

    const canvas = root.append('g')
    const lines = canvas.append('g').selectAll('line').data(edges).join('line')
      .attr('class', 'edge').attr('stroke-width', e => thickness(e.weight))
    const dots = canvas.append('g').selectAll<SVGGElement, Node>('g').data(nodes).join('g')
      .attr('class', n => `node${n.id === graph.center_id ? ' is-center' : ''}${n.is_bridge ? ' is-bridge' : ''}`)
      .attr('tabindex', 0).attr('role', 'button')
      .attr('aria-label', n => `${n.name}, ${count(n.publications, 'paper')}, ${shared.has(n.id) ? `${full(shared.get(n.id))} with the center` : n.id === graph.center_id ? 'center of the network' : 'not a direct coauthor of the center'}`)
    dots.append('circle').attr('r', radius)
    dots.filter(n => Boolean(n.is_bridge)).append('circle').attr('class', 'ring').attr('r', n => radius(n) + 3.5)
    // Names sit above every circle.
    const labels = canvas.append('g').attr('aria-hidden', 'true').selectAll<SVGTextElement, Node>('text').data(nodes).join('text')
      .attr('class', n => `node-name${n.id === graph.center_id ? ' is-center' : ''}${labelled.has(n.id) ? ' is-labelled' : ''}`)
      .attr('dy', n => radius(n) + LABEL_GAP).text(n => shortName(n.name))

    const place = () => {
      lines.attr('x1', e => e.source.x!).attr('y1', e => e.source.y!).attr('x2', e => e.target.x!).attr('y2', e => e.target.y!)
      dots.attr('transform', n => `translate(${n.x},${n.y})`)
      labels.attr('x', n => n.x!).attr('y', n => n.y!)
    }
    place()

    zoom.current = d3.zoom<SVGSVGElement, unknown>()
      .scaleExtent([.5, 5])
      // The wheel and a single finger keep scrolling the page.
      .filter(event => event.type !== 'wheel' && !event.button && !(event.touches?.length === 1))
      .on('start', () => setTip(undefined))
      .on('zoom', e => canvas.attr('transform', e.transform))
    root.call(zoom.current)

    const at = (event: MouseEvent) => {
      const rect = box.current!.getBoundingClientRect()
      return { x: Math.min(event.clientX - rect.left + 14, Math.max(0, rect.width - 250)), y: event.clientY - rect.top + 14 }
    }
    const near = (id?: string) => {
      const keep = new Set([id])
      edges.forEach(e => { if (e.source.id === id) keep.add(e.target.id); if (e.target.id === id) keep.add(e.source.id) })
      root.selectAll<SVGElement, Node>('.node, .node-name').classed('is-far', n => Boolean(id) && !keep.has(n.id)).classed('is-near', n => n.id === id)
      lines.classed('is-far', e => Boolean(id) && e.source.id !== id && e.target.id !== id)
    }
    dots
      .on('click', (_, n) => setSelected(n.id))
      .on('keydown', (event, n) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelected(n.id) } })
      .on('focus', (_, n) => near(n.id)).on('blur', () => near())
      .on('mouseenter mousemove', (event, n) => {
        near(n.id)
        setTip({ title: n.name, lines: [count(n.publications, 'paper'), n.id === graph.center_id ? 'Center of this network' : `${full(shared.get(n.id) ?? 0)} with ${names.get(graph.center_id)}`, ...(n.is_bridge ? ['Links two or more groups'] : [])], ...at(event) })
      })
      .on('mouseleave', () => { near(); setTip(undefined) })
      .call(d3.drag<SVGGElement, Node>().filter(event => !event.touches && !event.button).clickDistance(4)
        .on('start', () => setTip(undefined))
        .on('drag', (event, n) => { n.x = event.x; n.y = event.y; place() }))
    lines
      .on('mouseenter mousemove', (event, e) => setTip({ title: `${e.source.name} and ${e.target.name}`, lines: [`${count(e.weight, 'paper')} together`], ...at(event) }))
      .on('mouseleave', () => setTip(undefined))

    return () => { root.on('.zoom', null) }
    // shared and names are derived from graph.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph, width, height, compact])

  // Fade everything outside the chosen group or the typed name.
  useEffect(() => {
    const members = group === undefined ? undefined : new Set(graph.nodes.filter(n => n.community_id === group).map(n => n.id))
    const text = highlight.trim().toLowerCase()
    const hidden = (id: string) => Boolean((members && !members.has(id)) || (text && !names.get(id)?.toLowerCase().includes(text)))
    const root = d3.select(svg.current)
    root.selectAll<SVGElement, Node>('.node, .node-name').classed('is-hidden', n => hidden(n.id)).classed('is-selected', n => n.id === selected)
    root.selectAll<SVGLineElement, Edge>('.edge').classed('is-hidden', e => hidden(byId(e.source)) || hidden(byId(e.target)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [group, highlight, selected, graph, width, height])

  const scale = (k: number) => { if (svg.current && zoom.current) d3.select(svg.current).call(zoom.current.scaleBy, k) }
  const reset = () => { if (svg.current && zoom.current) d3.select(svg.current).call(zoom.current.transform, d3.zoomIdentity) }

  // A saved file has no access to the page styles, so write the drawn colors into it.
  const saveSvg = () => {
    if (!svg.current) return
    const copy = svg.current.cloneNode(true) as SVGSVGElement
    const originals = svg.current.querySelectorAll('circle, line, text')
    copy.querySelectorAll('circle, line, text').forEach((el, i) => {
      const style = getComputedStyle(originals[i])
      for (const name of ['fill', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'paint-order', 'opacity', 'font-size', 'text-anchor', 'display']) el.setAttribute(name, style.getPropertyValue(name))
      el.setAttribute('font-family', 'IBM Plex Sans, sans-serif')
    })
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    copy.style.background = getComputedStyle(document.body).backgroundColor
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `coauthors-${graph.center_id}.svg`
    link.click()
    URL.revokeObjectURL(url)
  }

  const person = graph.nodes.find(n => n.id === selected)
  const groups = graph.communities?.filter(c => c.size > 1) ?? []

  return (
    <div className="network">
      <div className="network-canvas" ref={box}>
        <svg ref={svg} width={width} height={height} viewBox={`0 0 ${width || 1} ${height}`} role="group" aria-label={`Coauthor network of ${names.get(graph.center_id)}. Tab moves between researchers, Enter selects one.`} />
        {tip && <div className="chart-tooltip" style={{ left: tip.x, top: tip.y }} aria-hidden="true"><strong>{tip.title}</strong>{tip.lines.map(l => <p key={l}>{l}</p>)}</div>}
        <div className="network-tools">
          <button type="button" aria-label="Zoom in" onClick={() => scale(1.35)}>+</button>
          <button type="button" aria-label="Zoom out" onClick={() => scale(.74)}>−</button>
          <button type="button" onClick={reset}>Reset</button>
          <button type="button" onClick={saveSvg}>Save SVG</button>
        </div>
      </div>
      <div className="network-readout" aria-live="polite">
        {person ? <>
          <p><strong><Name>{person.name}</Name></strong> {count(person.publications, 'paper')}, {count(person.collaborators, 'coauthor')}{person.id !== graph.center_id && `, ${full(shared.get(person.id) ?? 0)} with ${names.get(graph.center_id)}`}</p>
          <div className="actions">
            {person.id !== graph.center_id && onCenterNode && <button type="button" onClick={() => onCenterNode(person.id)}>{compact ? 'Open network' : 'Move to the center'}</button>}
            <a className="button" href={`/authors/${person.id}`}>Open profile</a>
          </div>
        </> : <p className="note">Select a researcher for details. Larger circles have more papers with the center, thicker lines more papers together. A dashed ring marks people who link groups.</p>}
      </div>
      {groups.length > 1 && (
        <div className="network-groups">
          <p className="note">Groups that write together. Choose one to see it alone.</p>
          <div className="chips">
            {groups.slice(0, 10).map(c => <button key={c.community_id} type="button" aria-pressed={group === c.community_id} onClick={() => setGroup(group === c.community_id ? undefined : c.community_id)}>{c.label}</button>)}
          </div>
        </div>
      )}
    </div>
  )
}
