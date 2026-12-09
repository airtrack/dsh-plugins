/**
 * Minimal `react/jsx-runtime` shim for dependencies compiled against the
 * automatic JSX runtime. It builds elements with `React.createElement` from the
 * page's single React runtime, so no second React copy or version-specific
 * element format enters the panel.
 */
import * as React from 'react'

export const Fragment = React.Fragment

function createElement(type: any, props: any, key: any) {
  if (key === undefined || key === null) return React.createElement(type, props)
  const { key: _ignored, ...rest } = props ?? {}
  return React.createElement(type, { ...rest, key })
}

export function jsx(type: any, props: any, key?: any) {
  return createElement(type, props, key)
}

export const jsxs = jsx
export const jsxDEV = jsx
