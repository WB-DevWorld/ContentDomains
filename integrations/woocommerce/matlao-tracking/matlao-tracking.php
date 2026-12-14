<?php
/**
 * Plugin Name: Matlao sales tracking
 * Description: Tells Matlao about orders from buyers Matlao sent to this store, so Matlao can bill its agreed commission (M-117 addendum). Sends nothing else.
 * Version: 1.0.0
 * Requires Plugins: woocommerce
 * Requires PHP: 8.0
 * License: Proprietary
 *
 * How it works: Matlao's "Buy on" link adds ?matlao_click=<id>. The plugin keeps that id in a
 * cookie for 30 days, writes it on the order made at checkout, and when the order is paid
 * (processing or completed) or refunded, POSTs { orderId, clickId, status, currency, totalMinor }
 * to Matlao with the store's tracking token. The total is the goods after discounts, without
 * delivery or tax. A failed report is tried again by WooCommerce's Action Scheduler.
 */

if (!defined('ABSPATH')) exit;

const MATLAO_TRACKING_COOKIE = 'matlao_click';
const MATLAO_TRACKING_META = '_matlao_click';
const MATLAO_TRACKING_DAYS = 30;

function matlao_tracking_option(string $name): string {
	$value = get_option('matlao_tracking_' . $name, '');
	return is_string($value) ? trim($value) : '';
}

function matlao_tracking_valid_click($value): ?string {
	if (!is_string($value)) return null;
	$value = strtolower(trim($value));
	return preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $value) ? $value : null;
}

// 1. Keep the click id the buyer arrived with.
add_action('init', function () {
	$click = matlao_tracking_valid_click($_GET['matlao_click'] ?? null);
	if (!$click || headers_sent()) return;
	setcookie(MATLAO_TRACKING_COOKIE, $click, [
		'expires' => time() + MATLAO_TRACKING_DAYS * DAY_IN_SECONDS, 'path' => COOKIEPATH ?: '/',
		'domain' => COOKIE_DOMAIN ?: '', 'secure' => is_ssl(), 'httponly' => true, 'samesite' => 'Lax',
	]);
	$_COOKIE[MATLAO_TRACKING_COOKIE] = $click;
});

// 2. Write it on the order, for the classic checkout and the block checkout.
function matlao_tracking_tag_order($order): void {
	if (!$order instanceof WC_Order || $order->get_meta(MATLAO_TRACKING_META)) return;
	$click = matlao_tracking_valid_click($_COOKIE[MATLAO_TRACKING_COOKIE] ?? null);
	if (!$click) return;
	$order->update_meta_data(MATLAO_TRACKING_META, $click);
	$order->save_meta_data();
}
add_action('woocommerce_checkout_order_created', 'matlao_tracking_tag_order');
add_action('woocommerce_store_api_checkout_order_processed', 'matlao_tracking_tag_order');

// 3. Report paid and refunded orders.
function matlao_tracking_goods_minor(WC_Order $order): int {
	$goods = (float) $order->get_total() - (float) $order->get_shipping_total() - (float) $order->get_total_tax();
	return max(0, (int) round($goods * 100));
}

function matlao_tracking_report(int $order_id, string $status, int $attempt = 1): void {
	$order = wc_get_order($order_id);
	if (!$order) return;
	$click = matlao_tracking_valid_click($order->get_meta(MATLAO_TRACKING_META));
	if (!$click) return;
	$done = '_matlao_reported_' . $status;
	if ($order->get_meta($done)) return;
	$api = rtrim(matlao_tracking_option('api_url'), '/');
	$store = matlao_tracking_option('store_key');
	$token = matlao_tracking_option('token');
	if ($api === '' || $store === '' || $token === '') return;
	$response = wp_remote_post($api . '/api/shop/stores/' . rawurlencode($store) . '/conversions', [
		'timeout' => 10,
		'headers' => ['Authorization' => 'Bearer ' . $token, 'Content-Type' => 'application/json'],
		'body' => wp_json_encode([
			'orderId' => (string) $order->get_order_number(), 'clickId' => $click, 'status' => $status,
			'currency' => $order->get_currency(), 'totalMinor' => matlao_tracking_goods_minor($order),
		]),
	]);
	$code = is_wp_error($response) ? 0 : (int) wp_remote_retrieve_response_code($response);
	if ($code === 200) {
		$order->update_meta_data($done, gmdate('c'));
		$order->save_meta_data();
		$order->add_order_note(sprintf('Matlao told: order %s.', $status));
		return;
	}
	// 4xx other than 429 will not get better by trying again: note it and stop.
	if ($code >= 400 && $code < 500 && $code !== 429) {
		$order->add_order_note(sprintf('Matlao refused the %s report (HTTP %d): %s', $status, $code, wp_strip_all_tags(wp_remote_retrieve_body($response))));
		return;
	}
	if ($attempt < 6 && function_exists('as_schedule_single_action')) {
		as_schedule_single_action(time() + 300 * $attempt, 'matlao_tracking_retry', [$order_id, $status, $attempt + 1], 'matlao');
	}
}
add_action('matlao_tracking_retry', 'matlao_tracking_report', 10, 3);
add_action('woocommerce_order_status_processing', fn ($id) => matlao_tracking_report((int) $id, 'paid'));
add_action('woocommerce_order_status_completed', fn ($id) => matlao_tracking_report((int) $id, 'paid'));
add_action('woocommerce_order_status_refunded', fn ($id) => matlao_tracking_report((int) $id, 'refunded'));

// 4. Settings: WooCommerce › Settings › Advanced › Matlao.
add_filter('woocommerce_get_sections_advanced', function ($sections) {
	$sections['matlao'] = 'Matlao';
	return $sections;
});
add_filter('woocommerce_get_settings_advanced', function ($settings, $section) {
	if ($section !== 'matlao') return $settings;
	return [
		['type' => 'title', 'id' => 'matlao_tracking', 'title' => 'Matlao sales tracking', 'desc' => 'Copy these from Matlao › Admin › Shop › Connected stores. Only orders from buyers Matlao sent here are reported.'],
		['type' => 'text', 'id' => 'matlao_tracking_api_url', 'title' => 'Matlao address', 'placeholder' => 'https://matlao.com'],
		['type' => 'text', 'id' => 'matlao_tracking_store_key', 'title' => 'Store key'],
		['type' => 'password', 'id' => 'matlao_tracking_token', 'title' => 'Tracking token', 'desc' => 'Starts with mts_. Shown once in Matlao; make a new one there if it is lost.'],
		['type' => 'sectionend', 'id' => 'matlao_tracking'],
	];
}, 10, 2);
