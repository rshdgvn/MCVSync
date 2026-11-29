<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('client_order_forms', function (Blueprint $table) {
            $table->index(['branch_id', 'created_at'], 'client_order_forms_branch_created_index');
            $table->index('created_at');
            $table->index('picking_completed_at');
        });

        Schema::table('deliveries', function (Blueprint $table) {
            $table->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::table('deliveries', function (Blueprint $table) {
            $table->dropIndex(['created_at']);
        });

        Schema::table('client_order_forms', function (Blueprint $table) {
            $table->dropIndex(['picking_completed_at']);
            $table->dropIndex(['created_at']);
            $table->dropIndex('client_order_forms_branch_created_index');
        });
    }
};
