<?php
header('Content-Type: application/json');
header("Access-Control-Allow-Origin: *");

$conn = new mysqli("localhost", "root", "", "smartstore");
if ($conn->connect_error) { die(json_encode(["error" => "Connection failed"])); }

$action = $_REQUEST['action'] ?? '';

// Auto-clean old data
$conn->query("DELETE FROM requests WHERE created_at < NOW() - INTERVAL 12 HOUR");

// --- BUYER LOGIC ---

if ($action === 'create_request') {
    $buyer = $_POST['buyer_name'] ?? 'Shopper';
    $desc = $_POST['description'];
    
    $stmt = $conn->prepare("INSERT INTO requests (buyer_name, description) VALUES (?, ?)");
    $stmt->bind_param("ss", $buyer, $desc);
    $stmt->execute();
    echo json_encode(['status' => 'success', 'request_id' => $stmt->insert_id]);
    exit;
}

if ($action === 'get_offers') {
    $id = (int)$_GET['request_id'];
    $res = $conn->query("SELECT * FROM offers WHERE request_id = $id");
    echo json_encode($res->fetch_all(MYSQLI_ASSOC));
    exit;
}

// 🛑 DELETE REQUEST LOGIC
if ($action === 'close_request') {
    $id = (int)$_POST['request_id'];
    
    // 1. Delete the request
    $stmt = $conn->prepare("DELETE FROM requests WHERE id = ?");
    $stmt->bind_param("i", $id);
    $stmt->execute();
    
    // 2. Optional: Delete associated offers to keep DB clean
    $stmtOffers = $conn->prepare("DELETE FROM offers WHERE request_id = ?");
    $stmtOffers->bind_param("i", $id);
    $stmtOffers->execute();

    echo json_encode(['status' => 'success']);
    exit;
}

if ($action === 'get_habits') {
    $res = $conn->query("SELECT avg_price FROM user_habits LIMIT 1");
    $row = $res->fetch_assoc();
    echo json_encode($row ?: ['avg_price' => 0]);
    exit;
}

// --- SELLER LOGIC ---

if ($action === 'get_requests') {
    $res = $conn->query("SELECT * FROM requests ORDER BY created_at DESC");
    echo json_encode($res->fetch_all(MYSQLI_ASSOC));
    exit;
}

if ($action === 'add_offer') {
    $stmt = $conn->prepare("INSERT INTO offers (request_id, seller_name, product_name, price, contact, is_auto) VALUES (?, ?, ?, ?, ?, 0)");
    $stmt->bind_param("issis", $_POST['request_id'], $_POST['seller_name'], $_POST['product_name'], $_POST['price'], $_POST['contact']);
    $stmt->execute();
    echo json_encode(['status' => 'success']);
    exit;
}
?>