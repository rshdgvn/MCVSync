<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('client_order_forms', function (Blueprint $table) {
            $table->timestamp('cancellation_requested_at')->nullable()->after('cancellation_requested');
            $table->index(['branch_id', 'cancellation_requested', 'cancellation_requested_at'], 'client_order_forms_cancellation_queue_index');
        });

        DB::table('client_order_forms')
            ->where('cancellation_requested', true)
            ->update(['cancellation_requested_at' => DB::raw('updated_at')]);
    }

    public function down(): void
    {
        Schema::table('client_order_forms', function (Blueprint $table) {
            $table->dropIndex('client_order_forms_cancellation_queue_index');
            $table->dropColumn('cancellation_requested_at');
        });
    }
};
