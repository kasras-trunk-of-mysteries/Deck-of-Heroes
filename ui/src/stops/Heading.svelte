<script lang="ts">
	let {title, ask = ""}: {title: string; ask?: string} = $props();
</script>

<header><h1>{title}</h1>{#if ask}<p>{ask}</p>{/if}</header>

<style>
	header { text-align: center; padding-bottom: 14px; }
	h1 { font: 700 38px/1.05 var(--title); color: var(--brass-light); text-shadow: 0 2px 4px rgb(var(--halo) / .8); }
	p { max-width: 660px; margin: 6px auto 0; font-size: 18px; line-height: 1.35; color: var(--chalk); text-shadow: 0 1px 3px rgb(var(--halo)); text-wrap: balance; }
</style>
