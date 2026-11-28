<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('client_order_forms', function (Blueprint $table) {
            $table->index(['branch_id', 'order_status', 'ready_for_delivery_at'], 'client_order_forms_dispatch_log_index');
            $table->index(['branch_id', 'order_status', 'updated_at'], 'client_order_forms_follow_up_index');
        });
    }

    public function down(): void
    {
        Schema::table('client_order_forms', function (Blueprint $table) {
            $table->dropIndex('client_order_forms_dispatch_log_index');
            $table->dropIndex('client_order_forms_follow_up_index');
        });
    }
};
