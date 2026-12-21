<template>
	<view class="update-overlay" v-if="visible" @click="handleBackdrop">
		<view class="update-dialog" @click.stop>
			<view class="update-title-row">
				<text class="update-title">版本更新</text>
				<text class="update-version-pill">{{ versionLabel }}</text>
			</view>
			<view class="update-body" v-if="updateDesc">
				<text class="update-desc">{{ updateDesc }}</text>
			</view>

			<view class="update-actions">
				<view class="update-btn primary" @click="handleYes">去下载</view>
				<view class="update-btn secondary" @click="handleCancel">{{ forceUpdate ? '退出' : '取消' }}</view>
			</view>
		</view>
	</view>
</template>

<script>
import { onUpdateDialog, handleUpdateCancel, handleUpdateDownload, openDownloadUrl } from '@/utils/update'

export default {
	name: 'UpdateDialog',
	data() {
		return {
			visible: false,
			versionInfo: null,
			pageRoute: ''
		}
	},
	computed: {
		versionName() { return this.versionInfo ? this.versionInfo.versionName : '' },
		versionLabel() {
			const name = String(this.versionName || '')
			return /^v/i.test(name) ? name : `v${name}`
		},
		forceUpdate() { return this.versionInfo ? !!this.versionInfo.forceUpdate : false },
		updateDesc() {
			const raw = this.versionInfo && this.versionInfo.updateDesc ? String(this.versionInfo.updateDesc) : ''
			// 折叠空行，避免接口文案里的空行把条目间距拉得过大
			return raw.replace(/\r?\n[ \t]*(\r?\n)+/g, '\n').trim()
		}
	},
	mounted() {
		const pages = getCurrentPages()
		const top = pages[pages.length - 1]
		this.pageRoute = top && top.route ? top.route : ''
		// 注册全局更新回调，App 启动检测或手动检查都会走到这里
		onUpdateDialog((info) => {
			// 多页面都挂载了弹窗，只在当前显示的页面弹
			const cur = getCurrentPages()
			const curTop = cur[cur.length - 1]
			if (this.pageRoute && curTop && curTop.route && curTop.route !== this.pageRoute) return
			this.versionInfo = info
			this.visible = true
		})
	},
	methods: {
		close() {
			this.visible = false
			this.versionInfo = null
		},
		// 点遮罩：强制更新不可关闭；非强制等同"取消"
		handleBackdrop() {
			if (!this.forceUpdate) this.handleCancel()
		},
		// 返回键拦截入口：返回 true 表示已处理（阻止默认返回/退出）
		handleBackPress() {
			if (!this.visible) return false
			if (this.forceUpdate) {
				uni.showToast({ title: '请先完成版本更新', icon: 'none', duration: 1500 })
				return true
			}
			this.handleCancel()
			return true
		},
		// 去下载：强制更新时保持弹窗，避免跳浏览器后返回直接绕过
		handleYes() {
			handleUpdateDownload(this.versionInfo.versionCode)
			openDownloadUrl(this.versionInfo.downloadUrl)
			if (!this.forceUpdate) this.close()
		},
		// 非强制：取消（累计连续取消天数）；强制：退出应用
		handleCancel() {
			if (this.forceUpdate) {
				this.exitApp()
				return
			}
			const ignored = handleUpdateCancel(this.versionInfo.versionCode)
			this.close()
			if (ignored) {
				uni.showToast({ title: '已忽略该版本', icon: 'none', duration: 2000 })
			}
		},
		exitApp() {
			// #ifdef APP-PLUS
			if (typeof plus !== 'undefined' && plus.runtime) {
				plus.runtime.quit()
				return
			}
			// #endif
			// #ifdef H5
			window.close()
			// #endif
			uni.showToast({ title: '请关闭应用后重新打开', icon: 'none', duration: 2000 })
		}
	}
}
</script>

<style>
.update-overlay {
	position: fixed;
	top: 0; left: 0; right: 0; bottom: 0;
	background: rgba(0,0,0,0.5);
	z-index: 9999;
	display: flex;
	align-items: center;
	justify-content: center;
	animation: fadeIn 0.2s ease;
}
.update-dialog {
	width: 300px;
	max-width: 80%;
	background: #ffffff;
	border-radius: 12px;
	padding: 20px 0 0;
	overflow: hidden;
}
.update-title-row {
	display: flex;
	align-items: center;
	justify-content: flex-start;
	gap: 6px;
	margin-bottom: 10px;
	padding: 0 20px;
}
.update-title {
	font-size: 17px;
	font-weight: 700;
	color: #1c1c1e;
}
.update-version-pill {
	font-size: 11px;
	line-height: 1;
	padding: 4px 8px;
	border-radius: 7px;
	background: #f1edff;
	color: #7c5cfc;
	font-weight: 500;
}
.update-body {
	padding: 0 20px 16px;
	box-sizing: border-box;
}
.update-desc {
	display: block;
	font-size: 13px;
	line-height: 1.7;
	color: #3c3c43;
	white-space: pre-wrap;
}
.update-actions {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 8px;
	padding: 0 20px 16px;
}
.update-btn {
	width: 100%;
	height: 34px;
	border-radius: 6px;
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 14px;
}
.update-btn.primary {
	background: #7c5cfc;
	color: #ffffff;
	font-weight: 600;
}
.update-btn.primary:active { background: #6B4FD9; }
.update-btn.secondary {
	background: transparent;
	border: 1px solid #d1d1d6;
	color: #1c1c1e;
	font-weight: 500;
	box-sizing: border-box;
}
.update-btn.secondary:active { background: #f5f5f7; }
@keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
</style>
