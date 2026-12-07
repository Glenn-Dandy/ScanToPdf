/* global OC, OCA, t, n */
(function() {
	const icon = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M6 2h9l5 5v5H6zm8 1.5V8h4.5zM3 13h18v2H3zm3 3h14v4a2 2 0 0 1-2 2H6zm2 2v2h8v-2z"/></svg>'
	const tr = (text, vars) => t('scantopdf', text, vars)
	const trn = (singular, plural, count, vars) => n('scantopdf', singular, plural, count, vars)
	const url = (path) => OC.generateUrl('/apps/scantopdf' + path)

	async function api(method, path, body) {
		const response = await fetch(url(path), {
			method,
			headers: { 'Content-Type': 'application/json', requesttoken: OC.requestToken },
			body: body === undefined ? undefined : JSON.stringify(body),
		})
		const data = await response.json().catch(() => ({}))
		if (!response.ok) {
			throw new Error(data.message ? tr(data.message) : tr('The request failed'))
		}
		return data
	}

	function el(tag, props = {}, ...children) {
		const node = document.createElement(tag)
		Object.entries(props).forEach(([key, value]) => {
			if (key === 'class') {
				node.className = value
			} else if (key.startsWith('on')) {
				node.addEventListener(key.slice(2), value)
			} else {
				node[key] = value
			}
		})
		children.forEach((child) => child !== null && node.append(child))
		return node
	}

	// Tells the file list that the folder changed, it then loads it again and shows the new PDF
	function showInList(folder) {
		window._nc_event_bus?.emit('files:node:updated', folder)
	}

	function openDialog(folder) {
		let running = false

		const close = () => {
			if (running) {
				return
			}
			document.removeEventListener('keydown', onKey)
			backdrop.remove()
		}
		const onKey = (event) => event.key === 'Escape' && close()

		const dialog = el('div', { class: 'scantopdf-dialog', role: 'dialog', tabIndex: -1 })
		const backdrop = el('div', { class: 'scantopdf-backdrop', onclick: (event) => event.target === backdrop && close() }, dialog)
		// Keys pressed in the dialog must not reach the file list behind it: arrows and Enter would select and open files there
		;['keydown', 'keyup', 'keypress'].forEach((type) => backdrop.addEventListener(type, (event) => {
			event.stopPropagation()
			if (type === 'keydown' && event.key === 'Escape') {
				close()
			}
		}))
		// Escape still closes the dialog while the focus is outside of it
		document.addEventListener('keydown', onKey)
		document.body.append(backdrop)
		dialog.focus()

		const buttons = (...items) => el('div', { class: 'scantopdf-buttons' }, ...items)
		const closeButton = () => el('button', { type: 'button', textContent: tr('Close'), onclick: close })

		const showError = (message) => {
			running = false
			dialog.replaceChildren(
				el('h2', { textContent: tr('Scan to PDF') }),
				el('p', { class: 'scantopdf-status scantopdf-error', textContent: message }),
				buttons(closeButton()),
			)
		}

		const showDone = (job) => {
			running = false
			showInList(folder)
			dialog.replaceChildren(
				el('h2', { textContent: tr('Scan finished') }),
				el('p', { class: 'scantopdf-status', textContent: trn('%n page saved as {name}', '%n pages saved as {name}', job.pages, { name: job.fileName }) }),
				buttons(
					closeButton(),
					el('button', { type: 'button', class: 'primary', textContent: tr('Open PDF'), onclick: () => { window.location.href = OC.generateUrl('/f/{id}', { id: job.fileId }) } }),
				),
			)
		}

		const follow = (id, status) => {
			api('GET', '/job/' + id).then((job) => {
				if (job.status === 'done') {
					showDone(job)
				} else if (job.status === 'error') {
					showError(tr(job.message || 'The scan failed'))
				} else {
					status.textContent = job.pages > 0 ? trn('Scanning, %n page so far …', 'Scanning, %n pages so far …', job.pages) : tr('Scanner is starting …')
					setTimeout(() => follow(id, status), 1000)
				}
			}).catch((error) => showError(error.message))
		}

		const start = () => {
			running = true
			const status = el('p', { class: 'scantopdf-status', textContent: tr('Scanner is starting …') })
			dialog.replaceChildren(el('h2', { textContent: tr('Scan to PDF') }), status)
			api('POST', '/scan', { folder: folder.path, kind, dpi, paper, sheets, tag }).then((job) => follow(job.id, status)).catch((error) => showError(error.message))
		}

		// Picking the type only selects it, the scan starts with the Scan button once everything is set
		let kind = 'text'
		// 0 and '' leave the choice to the saved settings, for example when the defaults could not be loaded
		let dpi = 0
		let dpiPicked = false
		let paper = ''
		let sheets = 0
		let tag = ''
		let defaults = null

		const kinds = { text: [tr('Text'), tr('Letters and documents')], photo: [tr('Image'), tr('Photos and pictures, in color')] }
		const paperName = (value) => ({ a4: 'A4', a5: 'A5', a6: 'A6', letter: 'Letter', legal: 'Legal', auto: tr('Automatic'), receipt: tr('Receipt') })[value]
		const form = el('div', { class: 'scantopdf-form' })
		const row = (label, values, current, nameOf, pick, unit = '', hint = '') => [
			el('span', { class: 'scantopdf-label', textContent: label }),
			el('div', {},
				el('div', { class: 'scantopdf-options', role: 'group', ariaLabel: label },
					...values.map((value) => el('button', {
						type: 'button',
						class: value === current ? 'primary' : '',
						ariaPressed: String(value === current),
						textContent: nameOf(value),
						onclick: () => {
							pick(value)
							render()
						},
					})),
					unit ? el('span', { textContent: unit }) : null,
				),
				hint ? el('small', { class: 'scantopdf-hint', textContent: hint }) : null,
			),
		]
		// Too many tags for buttons, the shared list from picker.js. The server remembers the last choice of each user
		const tagRow = () => [
			el('span', { class: 'scantopdf-label', textContent: tr('Tag') }),
			OCA.ScanToPdf.tagPicker(defaults.tags, tag, (id) => { tag = id }).node,
		]
		const render = () => form.replaceChildren(
			...row(tr('Type'), ['text', 'photo'], kind, (value) => kinds[value][0], (value) => {
				kind = value
				// Text and images have their own saved resolution until one is picked here
				if (!dpiPicked && defaults !== null) {
					dpi = kind === 'photo' ? defaults.photoDpi : defaults.dpi
				}
			}, '', kinds[kind][1]),
			...(defaults === null ? [] : [
				...row(tr('Resolution'), defaults.resolutions, dpi, String, (value) => {
					dpi = value
					dpiPicked = true
				}, tr('dpi')),
				...row(tr('Page size'), defaults.papers, paper, paperName, (value) => { paper = value }),
			]),
			...row(tr('Feeder'), [1, 0], sheets, (value) => value === 1 ? tr('Single') : tr('All'), (value) => { sheets = value }),
			...(defaults === null ? [] : tagRow()),
		)
		render()
		api('GET', '/defaults').then((loaded) => {
			defaults = loaded
			dpi = kind === 'photo' ? loaded.photoDpi : loaded.dpi
			paper = loaded.paper
			tag = loaded.tag
			render()
		}).catch(() => {})

		dialog.append(
			el('h2', { textContent: tr('Scan to PDF') }),
			form,
			// Real buttons, links styled as buttons sit lower than the buttons next to them
			buttons(
				OC.isUserAdmin() ? el('button', { type: 'button', textContent: tr('Settings'), onclick: () => { window.location.href = OC.generateUrl('/settings/admin/scantopdf') } }) : null,
				el('button', { type: 'button', textContent: tr('Cancel'), onclick: close }),
				el('button', { type: 'button', class: 'primary', textContent: tr('Scan'), onclick: start }),
			),
		)
	}

	window._nc_newfilemenu.registerEntry({
		id: 'scantopdf',
		displayName: tr('Scan to PDF'),
		iconSvgInline: icon,
		order: 50,
		enabled: (context) => (context.permissions & OC.PERMISSION_CREATE) !== 0,
		handler: (context) => openDialog(context),
	})
})()
